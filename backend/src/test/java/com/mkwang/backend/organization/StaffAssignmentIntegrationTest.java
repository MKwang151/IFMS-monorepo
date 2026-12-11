package com.mkwang.backend.organization;

import com.mkwang.backend.common.exception.BadRequestException;
import com.mkwang.backend.common.exception.ConflictException;
import com.mkwang.backend.modules.auth.security.UserDetailsAdapter;
import com.mkwang.backend.modules.organization.dto.request.CreateDepartmentRequest;
import com.mkwang.backend.modules.organization.dto.request.UpdateDepartmentRequest;
import com.mkwang.backend.modules.organization.dto.response.DepartmentDetailResponse;
import com.mkwang.backend.modules.organization.entity.Department;
import com.mkwang.backend.modules.organization.service.DepartmentService;
import com.mkwang.backend.modules.user.dto.request.AdminUpdateUserRequest;
import com.mkwang.backend.modules.user.entity.Role;
import com.mkwang.backend.modules.user.entity.User;
import com.mkwang.backend.modules.user.service.UserService;
import jakarta.persistence.EntityManager;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;
import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest(properties = {
        "spring.rabbitmq.listener.simple.auto-startup=false", "spring.cache.type=none", "app.ai.enabled=false"
})
@EnabledIfEnvironmentVariable(named = "IFMS_TEST_DATABASE_URL", matches = ".*ledger_review.*")
class StaffAssignmentIntegrationTest {
    @DynamicPropertySource
    static void datasource(DynamicPropertyRegistry properties) {
        properties.add("spring.datasource.url", () -> System.getenv("IFMS_TEST_DATABASE_URL"));
        properties.add("spring.datasource.username", () -> System.getenv("IFMS_TEST_DATABASE_USER"));
        properties.add("spring.datasource.password", () -> System.getenv("IFMS_TEST_DATABASE_PASSWORD"));
    }

    @Autowired EntityManager em;
    @Autowired TransactionTemplate transactions;
    @Autowired UserService users;
    @Autowired DepartmentService departments;

    private final String suffix = UUID.randomUUID().toString().substring(0, 8);
    private Long sourceId, targetId, managerId, employeeId, replacementId, employeeRoleId;
    private Authentication adminSession;

    @BeforeEach
    void prepare() {
        transactions.executeWithoutResult(status -> {
            User admin = user("Admin", role("ADMIN"), null);
            var principal = new UserDetailsAdapter(admin);
            adminSession = new UsernamePasswordAuthenticationToken(principal, "", principal.getAuthorities());
            Department source = department("S");
            Department target = department("T");
            Role managerRole = role("MANAGER");
            Role employeeRole = role("EMPLOYEE");
            User manager = user("Manager", managerRole, source);
            source.setManager(manager);
            sourceId = source.getId();
            targetId = target.getId();
            managerId = manager.getId();
            employeeId = user("Employee", employeeRole, source).getId();
            replacementId = user("Replacement", managerRole, null).getId();
            employeeRoleId = employeeRole.getId();
        });
        signIn();
    }

    private void signIn() {
        SecurityContextHolder.getContext().setAuthentication(adminSession);
    }

    private Department department(String prefix) {
        Department department = Department.builder().code(prefix + suffix).name(prefix + suffix).build();
        em.persist(department);
        return department;
    }

    private Role role(String name) {
        return em.createQuery("select r from Role r where r.name = :name", Role.class)
                .setParameter("name", name).getSingleResult();
    }

    private User user(String name, Role role, Department department) {
        User user = User.builder().fullName(name).email(name + suffix + "@integration.invalid")
                .password("fixture").role(role).department(department).build();
        em.persist(user);
        return user;
    }

    private List<Long> members(Long departmentId) {
        return departments.getDepartmentDetail(departmentId).getMembers().stream()
                .map(DepartmentDetailResponse.MemberResponse::getId).toList();
    }

    @AfterEach
    void signOut() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void omittedDepartmentKeepsMembershipAndExplicitClearOrTransferUpdatesBothViews() {
        var renamed = users.adminUpdateUser(employeeId, AdminUpdateUserRequest.builder().fullName("Updated").build());
        assertEquals(sourceId, renamed.getDepartmentId());
        assertTrue(members(sourceId).contains(employeeId));
        assertThrows(BadRequestException.class, () -> users.adminUpdateUser(employeeId,
                AdminUpdateUserRequest.builder().clearDepartment(true).departmentId(targetId).build()));
        assertEquals(sourceId, users.getAdminUserDetail(employeeId).getDepartmentId());
        users.adminUpdateUser(employeeId, AdminUpdateUserRequest.builder().departmentId(targetId).build());
        assertFalse(members(sourceId).contains(employeeId));
        assertTrue(members(targetId).contains(employeeId));
        for (int attempt = 0; attempt < 2; attempt++) {
            assertNull(users.adminUpdateUser(employeeId,
                    AdminUpdateUserRequest.builder().clearDepartment(true).build()).getDepartmentId());
        }
        assertNull(users.getAdminUserDetail(employeeId).getDepartmentId());
        assertFalse(members(targetId).contains(employeeId));
    }

    @Test
    void departmentHeadMustHandOverBeforeTransferDemotionOrRemoval() {
        for (var change : List.of(AdminUpdateUserRequest.builder().roleId(employeeRoleId).build(),
                AdminUpdateUserRequest.builder().departmentId(targetId).build(),
                AdminUpdateUserRequest.builder().clearDepartment(true).build())) {
            change.setFullName("Should roll back");
            assertThrows(ConflictException.class, () -> users.adminUpdateUser(managerId, change));
        }
        assertEquals(managerId, departments.getDepartmentDetail(sourceId).getManager().getId());
        var original = users.getAdminUserDetail(managerId);
        assertEquals("Manager", original.getFullName());
        assertEquals(sourceId, original.getDepartmentId());
        assertEquals("MANAGER", original.getRole());
        departments.updateDepartment(sourceId, UpdateDepartmentRequest.builder().managerId(replacementId).build());
        var moved = users.adminUpdateUser(managerId,
                AdminUpdateUserRequest.builder().departmentId(targetId).roleId(employeeRoleId).build());
        assertEquals("EMPLOYEE", moved.getRole());
        assertEquals(targetId, moved.getDepartmentId());
        assertEquals(replacementId, departments.getDepartmentDetail(sourceId).getManager().getId());
        assertTrue(members(sourceId).contains(replacementId));
        assertFalse(members(sourceId).contains(managerId));
        assertTrue(members(targetId).contains(managerId));
        departments.updateDepartment(sourceId, UpdateDepartmentRequest.builder().clearManager(true).build());
        users.adminUpdateUser(replacementId, AdminUpdateUserRequest.builder().clearDepartment(true).build());
        assertNull(departments.getDepartmentDetail(sourceId).getManager());
        assertFalse(members(sourceId).contains(replacementId));
    }

    @Test
    void newDepartmentShowsItsHeadInMembersImmediatelyAndAfterReload() {
        var created = departments.createDepartment(CreateDepartmentRequest.builder().name("N" + suffix)
                .code("N" + suffix).managerId(replacementId).build());
        assertEquals(replacementId, created.getManager().getId());
        assertEquals(replacementId, created.getMembers().getFirst().getId());
        assertEquals(List.of(replacementId), members(created.getId()));
        assertEquals(created.getId(), users.getAdminUserDetail(replacementId).getDepartmentId());
    }

    @Test
    void recordsEmailBasedAuditorDuringDepartmentChange() {
        UserDetailsAdapter principal = (UserDetailsAdapter) adminSession.getPrincipal();
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(
                principal.getUsername(), "", adminSession.getAuthorities()));
        users.adminUpdateUser(employeeId, AdminUpdateUserRequest.builder().departmentId(targetId).build());
        Long auditActor = transactions.execute(status -> em.find(User.class, employeeId).getUpdatedBy());
        assertEquals(principal.getUser().getId(), auditActor);
    }

    @Test
    void concurrentProfileChangeKeepsCommittedAdminTransfer() {
        transactions.executeWithoutResult(status -> {
            User employee = em.find(User.class, employeeId);
            assertEquals(sourceId, employee.getDepartment().getId());
            independently(() -> users.adminUpdateUser(employeeId,
                    AdminUpdateUserRequest.builder().departmentId(targetId).build()));
            employee.setFullName("New display name");
        });
        var detail = users.getAdminUserDetail(employeeId);
        assertEquals("New display name", detail.getFullName());
        assertEquals(targetId, detail.getDepartmentId());
    }

    @Test
    void earlierExcelLookupCannotAssignAUserAlreadyAppointedByAnotherAdministrator() {
        assertThrows(BadRequestException.class, () -> transactions.executeWithoutResult(status -> {
            User cached = users.getUserById(replacementId);
            assertNull(cached.getDepartment());
            independently(() -> departments.updateDepartment(targetId,
                    UpdateDepartmentRequest.builder().managerId(replacementId).build()));
            departments.createDepartment(CreateDepartmentRequest.builder().name("N" + suffix)
                    .code("N" + suffix).managerId(replacementId).build());
        }));
        assertEquals(replacementId, departments.getDepartmentDetail(targetId).getManager().getId());
        assertEquals(targetId, users.getAdminUserDetail(replacementId).getDepartmentId());
    }

    private void independently(Runnable change) {
        var other = new TransactionTemplate(transactions.getTransactionManager());
        other.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        other.executeWithoutResult(status -> change.run());
    }

    @Test
    void simultaneousAppointmentAndTransferLeaveOneValidAssignment() throws Exception {
        CountDownLatch ready = new CountDownLatch(2);
        CountDownLatch start = new CountDownLatch(1);
        try (var pool = Executors.newFixedThreadPool(2)) {
            var appoint = pool.submit(contest(ready, start, () -> departments.updateDepartment(sourceId,
                    UpdateDepartmentRequest.builder().managerId(replacementId).build())));
            var transfer = pool.submit(contest(ready, start, () -> users.adminUpdateUser(replacementId,
                    AdminUpdateUserRequest.builder().departmentId(targetId).build())));
            assertTrue(ready.await(10, TimeUnit.SECONDS));
            start.countDown();
            boolean appointed = appoint.get(15, TimeUnit.SECONDS);
            assertNotEquals(appointed, transfer.get(15, TimeUnit.SECONDS));
            assertEquals(appointed ? replacementId : managerId,
                    departments.getDepartmentDetail(sourceId).getManager().getId());
            assertEquals(appointed ? sourceId : targetId, users.getAdminUserDetail(replacementId).getDepartmentId());
        } finally {
            start.countDown();
        }
    }

    private Callable<Boolean> contest(CountDownLatch ready, CountDownLatch start, Runnable action) {
        return () -> {
            signIn();
            try {
                ready.countDown();
                assertTrue(start.await(10, TimeUnit.SECONDS));
                action.run();
                return true;
            } catch (BadRequestException | ConflictException expected) {
                return false;
            } finally {
                signOut();
            }
        };
    }
}
