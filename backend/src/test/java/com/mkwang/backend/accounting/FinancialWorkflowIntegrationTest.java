package com.mkwang.backend.accounting;

import com.mkwang.backend.common.exception.BaseException;
import com.mkwang.backend.modules.accounting.dto.request.*;
import com.mkwang.backend.modules.accounting.entity.*;
import com.mkwang.backend.modules.accounting.service.*;
import com.mkwang.backend.modules.ai.entity.DocumentExtraction;
import com.mkwang.backend.modules.auth.security.UserDetailsAdapter;
import com.mkwang.backend.modules.organization.entity.Department;
import com.mkwang.backend.modules.notification.publisher.WithdrawalPendingRecorded;
import com.mkwang.backend.modules.notification.service.WithdrawalPendingNotificationService;
import com.mkwang.backend.modules.profile.entity.*;
import com.mkwang.backend.modules.project.entity.*;
import com.mkwang.backend.modules.request.dto.request.*;
import com.mkwang.backend.modules.request.dto.response.RequestDetailResponse;
import com.mkwang.backend.modules.request.entity.*;
import com.mkwang.backend.modules.request.service.RequestService;
import com.mkwang.backend.modules.spreadsheet.service.SpreadsheetService;
import com.mkwang.backend.modules.user.entity.*;
import com.mkwang.backend.modules.wallet.entity.*;
import com.mkwang.backend.modules.wallet.service.WalletService;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.mock.web.MockMultipartFile;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import java.io.*;
import java.math.BigDecimal;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import static org.junit.jupiter.api.Assertions.*;

/** Real domain services and PostgreSQL. Fixtures exist only in an explicitly isolated database. */
@SpringBootTest(properties={"spring.main.web-application-type=servlet", "spring.rabbitmq.listener.simple.auto-startup=false",
        "spring.cache.type=none", "spring.datasource.hikari.maximum-pool-size=8", "logging.level.root=WARN", "logging.level.com.mkwang.backend=WARN", "logging.level.org.hibernate.SQL=WARN", "logging.level.org.hibernate.orm.jdbc.bind=WARN"})
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
@EnabledIfEnvironmentVariable(named="IFMS_TEST_DATABASE_URL",matches=".*ledger_review.*")
class FinancialWorkflowIntegrationTest {
    @DynamicPropertySource static void properties(DynamicPropertyRegistry p) {
        p.add("spring.datasource.url",()->System.getenv("IFMS_TEST_DATABASE_URL"));
        p.add("spring.datasource.username",()->System.getenv("IFMS_TEST_DATABASE_USER"));
        p.add("spring.datasource.password",()->System.getenv("IFMS_TEST_DATABASE_PASSWORD"));
        p.add("spring.data.redis.url",()->"redis://localhost:56379");
        p.add("spring.rabbitmq.addresses",()->"amqp://guest:guest@localhost:55672");
        p.add("app.ai.enabled",()->false);
    }
    @MockitoBean com.mkwang.backend.modules.notification.publisher.NotificationPublisher notifications;
    @MockitoBean com.mkwang.backend.modules.mail.publisher.MailPublisher mail;
    @MockitoBean com.mkwang.backend.modules.audit.publisher.AuditPublisher audit;
    @Autowired EntityManager em; @Autowired PlatformTransactionManager tm; @Autowired PasswordEncoder passwords;
    @Autowired RequestService requests; @Autowired WalletService wallets; @Autowired CompanyFundService fund;
    @Autowired com.mkwang.backend.modules.accounting.service.BankEvidenceService bankEvidence;
    @Autowired PayrollManagementService payroll; @Autowired AccountingCorrectionService corrections;
    @Autowired com.mkwang.backend.modules.accounting.service.PayrollReplacementService payrollReplacement;
    @Autowired SpreadsheetService excel;
    @Autowired AccountingCostReconciliationService costReconciliation; @Autowired AccountingOpeningService opening;
    @Autowired AccountingBackfillService history;
    @Autowired com.mkwang.backend.modules.spreadsheet.service.FinancialLookupService lookups;
    @Autowired List<com.mkwang.backend.modules.spreadsheet.service.ExcelDataset> excelDatasets;
    @Autowired AccountingJournalService journalService;
    @Autowired AccountingReportService reports;
    @Autowired com.mkwang.backend.modules.audit.service.AuditLogService audits;
    @Autowired com.mkwang.backend.modules.profile.service.ProfileService profiles;
    @Autowired AccountingPeriodService periods;
    @Autowired PayslipService slips;
    @Autowired com.mkwang.backend.modules.project.service.ManagerProjectService managerProjects;
    @Autowired com.mkwang.backend.modules.organization.service.DepartmentService departments;
    @Autowired org.springframework.context.ApplicationEventPublisher events;
    @Autowired WithdrawalPendingNotificationService withdrawalNotices;
    @Autowired com.mkwang.backend.modules.config.service.SystemConfigService settings;
    @Autowired com.mkwang.backend.modules.notification.service.NotificationService notificationService;

    @Test void cfoGroupsPendingDepartmentTopupsBeforePagination() {
        tx.executeWithoutResult(transaction -> {
            var manager = em.find(User.class, actors.get("MANAGER").getId());
            var financeId = manager.getDepartment().getId();
            var other = em.find(Department.class, otherDepartmentId);
            var secondManager = User.builder().email("department-manager." + suffix + "@integration.invalid")
                    .fullName("Second manager " + suffix).password(manager.getPassword()).role(manager.getRole())
                    .department(other).build();
            var formerManager = User.builder().email("former-manager." + suffix + "@integration.invalid")
                    .fullName("Former manager " + suffix).password(manager.getPassword()).role(manager.getRole()).build();
            em.persist(secondManager);
            em.persist(formerManager);

            String keyword = "CFO grouping " + suffix;
            var financeRequests = new ArrayList<Request>();
            for (int index = 0; index < 12; index++) {
                financeRequests.add(cfoGroupingFixture(manager, keyword, "F" + index,
                        money("1000.25").add(BigDecimal.valueOf(index)), RequestStatus.PENDING));
            }
            var otherRequest = cfoGroupingFixture(secondManager, keyword, "S0", money("2000.50"), RequestStatus.PENDING);
            cfoGroupingFixture(secondManager, keyword, "S1", money("2000.50"), RequestStatus.PENDING);
            var unassigned = cfoGroupingFixture(formerManager, keyword, "U0", money("1500.75"), RequestStatus.PENDING);
            cfoGroupingFixture(manager, keyword, "R0", money("5000"), RequestStatus.REJECTED);
            em.flush();

            login("CFO");
            var groups = requests.getCfoPendingDepartmentGroups(keyword);
            assertEquals(3, groups.size());
            var finance = groups.stream().filter(group -> financeId.equals(group.departmentId())).findFirst().orElseThrow();
            assertEquals(12, finance.requestCount().longValue());
            assertEquals(0, money("12069.00").compareTo(finance.requestedAmount()));
            var secondary = groups.stream().filter(group -> otherDepartmentId.equals(group.departmentId())).findFirst().orElseThrow();
            assertEquals(2, secondary.requestCount().longValue());
            assertEquals(0, money("4001.00").compareTo(secondary.requestedAmount()));
            assertEquals(0, money("1500.75").compareTo(groups.stream().filter(group -> group.departmentId() == null)
                    .findFirst().orElseThrow().requestedAmount()));

            var first = requests.getCfoApprovals(RequestStatus.PENDING, keyword, financeId, false, 0, 10);
            var second = requests.getCfoApprovals(RequestStatus.PENDING, keyword, financeId, false, 1, 10);
            assertEquals(12, first.getTotal());
            assertEquals(2, first.getTotalPages());
            assertEquals(10, first.getItems().size());
            assertEquals(2, second.getItems().size());
            var financeIds = new HashSet<Long>();
            first.getItems().forEach(item -> financeIds.add(item.getId()));
            second.getItems().forEach(item -> financeIds.add(item.getId()));
            assertEquals(financeRequests.stream().map(Request::getId).collect(java.util.stream.Collectors.toSet()), financeIds);
            assertEquals(List.of(otherDepartmentId), requests.getCfoPendingDepartmentGroups(other.getCode()).stream()
                    .map(group -> group.departmentId()).toList());
            assertEquals(2, requests.getCfoApprovals(RequestStatus.PENDING, secondManager.getFullName(), null, false, 0, 10).getTotal());
            assertEquals(unassigned.getId(), requests.getCfoApprovals(RequestStatus.PENDING, keyword, null, true, 0, 10)
                    .getItems().getFirst().getId());

            requests.approveCfoRequest(otherRequest.getId(), actorId(), new ApproveRequestRequest("CFO group fixture", money("1000")));
            var afterApproval = requests.getCfoPendingDepartmentGroups(keyword).stream()
                    .filter(group -> otherDepartmentId.equals(group.departmentId())).findFirst().orElseThrow();
            assertEquals(1, afterApproval.requestCount().longValue());
            assertEquals(0, money("2000.50").compareTo(afterApproval.requestedAmount()));
            assertEquals(1, requests.getCfoApprovals(RequestStatus.PENDING, keyword, otherDepartmentId, false, 0, 10).getTotal());

            login("EMPLOYEE");
            assertThrows(org.springframework.security.access.AccessDeniedException.class,
                    () -> requests.getCfoPendingDepartmentGroups(keyword));
            transaction.setRollbackOnly();
        });
    }

    private Request cfoGroupingFixture(User sender, String keyword, String code, BigDecimal amount, RequestStatus status) {
        var request = Request.builder().requestCode("CFO-" + suffix + "-" + code).requester(sender)
                .description(keyword).type(RequestType.DEPARTMENT_TOPUP).status(status).amount(amount).build();
        em.persist(request);
        return request;
    }

    @Test void reviewSettingsAttachmentLimitsApplyToCreationAndReplacementWithoutBreakingLegacyEdits() {
        String count = settings.getOrDefault("MAX_ATTACHMENT_COUNT","5");
        String size = settings.getOrDefault("MAX_ATTACHMENT_SIZE_MB","10");
        try {
            login("ADMIN");
            settings.batchUpdate(Map.of("MAX_ATTACHMENT_COUNT","2","MAX_ATTACHMENT_SIZE_MB","2"));
            login("EMPLOYEE");
            var first = settingsAttachment(1_048_576);
            var oldLarge = settingsAttachment(1_048_577);
            long id = requests.createRequest(settingsExpense(List.of(first,oldLarge)),actorId()).getId();
            login("ADMIN");
            assertThrows(BaseException.class,() -> settings.batchUpdate(Map.of("MAX_ATTACHMENT_COUNT","0")));
            settings.batchUpdate(Map.of("MAX_ATTACHMENT_COUNT","1","MAX_ATTACHMENT_SIZE_MB","1"));
            login("EMPLOYEE");
            assertEquals(1,requests.getAttachmentLimits().maxCount());
            assertEquals(1,requests.getAttachmentLimits().maxSizeMb());
            assertThrows(BaseException.class,() -> requests.createRequest(settingsExpense(List.of(first,oldLarge)),actorId()));
            assertThrows(BaseException.class,() -> requests.createRequest(settingsExpense(List.of(oldLarge)),actorId()));
            var edit = new UpdateRequestRequest();
            edit.setDescription("Only edit description under the new rules");
            assertEquals(2,requests.updateRequest(id,edit,actorId()).getAttachments().size());
            edit.setAttachments(List.of(oldLarge));
            assertThrows(BaseException.class,() -> requests.updateRequest(id,edit,actorId()));
            assertEquals(2,requests.getRequestDetail(id,actorId()).getAttachments().size());
            edit.setAttachments(List.of(settingsAttachment(1_048_576)));
            assertEquals(1,requests.updateRequest(id,edit,actorId()).getAttachments().size());
            System.out.printf("SETTINGS-ATTACH request=%d limit=1x1048576 old=2 edited=2 replacement=1%n",id);
        } finally {
            login("ADMIN");
            settings.batchUpdate(Map.of("MAX_ATTACHMENT_COUNT",count,"MAX_ATTACHMENT_SIZE_MB",size));
        }
    }

    private CreateRequestRequest settingsExpense(List<AttachmentRequest> attachments) {
        var input = new CreateRequestRequest();
        input.setType(RequestType.EXPENSE);
        input.setAmount(money("1000"));
        input.setDescription("Attachment limits fixture " + suffix);
        input.setProjectId(projectId);
        input.setPhaseId(phaseId);
        input.setCategoryId(categoryId);
        input.setAttachments(attachments);
        return input;
    }

    private AttachmentRequest settingsAttachment(long size) {
        var file = new AttachmentRequest();
        file.setFileName("receipt.pdf");
        file.setFileType("application/pdf");
        file.setCloudinaryPublicId("fixture/"+UUID.randomUUID());
        file.setUrl("https://integration.invalid/receipt.pdf");
        file.setSize(size);
        return file;
    }

    @Test void reviewSettingsNotificationRetentionStartsWhenReadAndDeploymentKeysAreReadOnly() {
        login("ADMIN");
        assertEquals("VND",settings.deploymentValue("DEFAULT_CURRENCY").orElseThrow());
        assertThrows(BaseException.class,() -> settings.batchUpdate(Map.of("PIN_LOCK_MINUTES","2")));
        assertThrows(BaseException.class,() -> settings.update("JWT_REFRESH_EXPIRY_DAYS","3"));
        assertThrows(BaseException.class,() -> settings.set("DEFAULT_CURRENCY","USD","fixture"));
        var employee = actors.get("EMPLOYEE").getId();
        tx.executeWithoutResult(transaction -> {
            settings.update("NOTIFICATION_RETAIN_DAYS","3");
            var ids = new ArrayList<Long>();
            for (int i=0;i<4;i++) {
                ids.add(((Number) em.createNativeQuery("""
                        INSERT INTO notifications(user_id,title,type,is_read,created_at,updated_at)
                        VALUES (:account,'Retention fixture','SYSTEM',false,LOCALTIMESTAMP-INTERVAL '80 days',LOCALTIMESTAMP)
                        RETURNING id
                        """).setParameter("account",employee).getSingleResult()).longValue());
            }
            login("EMPLOYEE");
            notificationService.markAsRead(ids.get(0),employee);
            notificationService.markAsRead(ids.get(1),employee);
            em.flush();
            em.createNativeQuery("UPDATE notifications SET read_at = LOCALTIMESTAMP-INTERVAL '2 days' WHERE id=:id")
                    .setParameter("id",ids.getFirst()).executeUpdate();
            em.clear();
            assertEquals(0,notificationService.deleteReadNotifications());
            settings.update("NOTIFICATION_RETAIN_DAYS","1");
            assertEquals(1,notificationService.deleteReadNotifications());
            assertEquals(2,notificationService.getUnreadCount(employee));
            notificationService.markAllAsRead(employee);
            assertEquals(0,notificationService.getUnreadCount(employee));
            assertEquals(0,notificationService.deleteReadNotifications());
            assertEquals(3,notificationService.getNotifications(employee,true,null,1,20).getTotal());
            System.out.printf("SETTINGS-RETENTION old=%d kept=%s deleted=0/1/0%n",ids.getFirst(),ids.subList(1,4));
            transaction.setRollbackOnly();
        });
    }
    TransactionTemplate tx; Map<String,User> actors; Long projectId,phaseId,categoryId,otherDepartmentId; String suffix;
    static final String PIN="27055";
    static BigDecimal money(String n){return new BigDecimal(n);}
    @BeforeEach void prepare() {
        tx=new TransactionTemplate(tm);suffix=UUID.randomUUID().toString().substring(0,8);actors=new HashMap<>();
        tx.executeWithoutResult(status->{
            Department dept=Department.builder().name("Test finance "+suffix).code("T"+suffix).totalProjectQuota(money("10000")).build();em.persist(dept);
            for(String role:List.of("ADMIN","CFO","ACCOUNTANT","MANAGER","TEAM_LEADER","EMPLOYEE")) {
                Role r=em.createQuery("select r from Role r where r.name=:name",Role.class).setParameter("name",role).getSingleResult();
                User user=User.builder().email(role.toLowerCase()+"."+suffix+"@integration.invalid").fullName(role+" "+suffix).password(passwords.encode("IntegrationFixtureOnly!2026")).role(r).department(dept).isFirstLogin(false).build();
                user.setProfile(UserProfile.builder().user(user).employeeCode(role.substring(0,2)+suffix).build());
                user.setSecuritySettings(UserSecuritySettings.builder().user(user).transactionPin(passwords.encode(PIN)).build());
                em.persist(user);actors.put(role,user);wallets.createWallet(WalletOwnerType.USER,user.getId());
            }
            Department other = Department.builder().name("Second department " + suffix).code("S" + suffix).build();
            em.persist(other); otherDepartmentId = other.getId();
            User second = User.builder().email("employee-alt." + suffix + "@integration.invalid").fullName("SECOND " + suffix)
                    .password(actors.get("EMPLOYEE").getPassword()).role(actors.get("EMPLOYEE").getRole())
                    .department(other).isFirstLogin(false).build();
            second.setProfile(UserProfile.builder().user(second).employeeCode("EX" + suffix).build());
            em.persist(second); actors.put("SECOND", second); wallets.createWallet(WalletOwnerType.USER,second.getId());
            Project secondProject = Project.builder().projectCode("IS" + suffix).name("Second project " + suffix)
                    .department(other).manager(actors.get("MANAGER")).totalBudget(money("10000000")).status(ProjectStatus.ACTIVE).build();
            em.persist(secondProject); wallets.createWallet(WalletOwnerType.PROJECT,secondProject.getId());
            wallets.createWallet(WalletOwnerType.DEPARTMENT,otherDepartmentId);
            dept.setManager(actors.get("MANAGER"));wallets.createWallet(WalletOwnerType.DEPARTMENT,dept.getId());
            Project project=Project.builder().projectCode("IT"+suffix).name("Integration "+suffix).department(dept).manager(actors.get("MANAGER")).totalBudget(money("5000")).status(ProjectStatus.ACTIVE).build();em.persist(project);projectId=project.getId();wallets.createWallet(WalletOwnerType.PROJECT,projectId);
            ProjectPhase phase=ProjectPhase.builder().phaseCode("IP"+suffix).project(project).name("Active phase").budgetLimit(money("5000")).status(PhaseStatus.ACTIVE).build();em.persist(phase);phaseId=phase.getId();project.setCurrentPhase(phase);
            for(String role:List.of("TEAM_LEADER","EMPLOYEE")){User u=actors.get(role);em.persist(ProjectMember.builder().id(new ProjectMemberId(projectId,u.getId())).project(project).user(u).projectRole(role.equals("TEAM_LEADER")?ProjectRole.LEADER:ProjectRole.MEMBER).build());}
            ExpenseCategory cat=em.createQuery("select c from ExpenseCategory c where c.isSystemDefault=true",ExpenseCategory.class).setMaxResults(1).getSingleResult();categoryId=cat.getId();
            em.persist(PhaseCategoryBudget.builder().id(new PhaseCategoryBudgetId(phaseId,categoryId)).phase(phase).category(cat).budgetLimit(money("5000")).build());
        });
        login("CFO");
        tx.executeWithoutResult(status -> em.createNativeQuery("UPDATE company_funds SET bank_account='IFMS-TEST' WHERE id=1").executeUpdate());
        Long evidenceId=bankEvidence.importLine("IFMS-TEST","IT-"+suffix,LocalDate.now(),"IN",money("10000"),"BOOKED","integration fixture",actorId(),null);
        SystemTopupRequest topup=new SystemTopupRequest();topup.setAmount(money("10000"));topup.setBankEvidenceId(evidenceId);fund.topup(topup);
        login("MANAGER");Long deptReq=create(RequestType.DEPARTMENT_TOPUP,"5000",null,false).getId();
        login("CFO");requests.approveCfoRequest(deptReq,actorId(),new ApproveRequestRequest("integration",null));
        login("TEAM_LEADER");Long prjReq=create(RequestType.PROJECT_TOPUP,"5000",null,false).getId();
        login("MANAGER");requests.approveManagerRequest(prjReq,actorId(),new ApproveRequestRequest("integration",null));
    }
    @AfterEach void clear(){SecurityContextHolder.clearContext();}
    void login(String role){var p=new UserDetailsAdapter(actors.get(role));SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(p,null,p.getAuthorities()));}
    Long actorId(){return ((UserDetailsAdapter)SecurityContextHolder.getContext().getAuthentication().getPrincipal()).getUser().getId();}
    RequestDetailResponse create(RequestType type,String amount,Long advance,boolean proof) {
        var r=new CreateRequestRequest();r.setType(type);r.setAmount(money(amount));r.setDescription("Integration evidence "+suffix);
        if(type!=RequestType.DEPARTMENT_TOPUP)r.setProjectId(projectId);
        if(List.of(RequestType.ADVANCE,RequestType.EXPENSE,RequestType.REIMBURSE).contains(type)){r.setPhaseId(phaseId);r.setCategoryId(categoryId);}
        r.setAdvanceBalanceId(advance);
        if(proof){var a=new AttachmentRequest();a.setFileName("proof.pdf");a.setCloudinaryPublicId("test/"+UUID.randomUUID());a.setUrl("https://integration.invalid/proof.pdf");a.setFileType("application/pdf");a.setSize(100L);r.setAttachments(List.of(a));}
        return requests.createRequest(r,actorId());
    }
    Long approved(RequestType type, String amount, Long advance, boolean proof) {
        return approved(type, amount, null, advance, proof);
    }
    Long approved(RequestType type, String requested, String partialApproval, Long advance, boolean proof) {
        login("EMPLOYEE");
        var request = create(type, requested, advance, proof);
        login("TEAM_LEADER");
        var decision = new ApproveRequestRequest("integration", partialApproval == null ? null : money(partialApproval));
        requests.approveTlRequest(request.getId(), actorId(), decision);
        return request.getId();
    }
    List<VerifyFinancialDocumentRequest> documents(Long requestId,String amount){return tx.execute(status->{Request r=em.find(Request.class,requestId);return List.of(new VerifyFinancialDocumentRequest(r.getAttachmentFiles().getFirst().getId(),"ISSUER-"+suffix,"DOC-"+requestId,LocalDate.now(),money(amount),money(amount)));});}
    BigDecimal cost(){return tx.execute(s->em.find(Project.class,projectId).getTotalSpent());}
    BigDecimal userCash(){return wallets.getWallet(WalletOwnerType.USER,actors.get("EMPLOYEE").getId()).getBalance();}
    Long advance(Long requestId){return tx.execute(s->em.createQuery("select a.id from AdvanceBalance a where a.advanceRequest.id=:id",Long.class).setParameter("id",requestId).getSingleResult());}
    BigDecimal debt(Long id){return tx.execute(s->em.find(AdvanceBalance.class,id).getRemainingAmount());}
    void clearTemplateRows(org.apache.poi.ss.usermodel.Sheet sheet) {
        for (int index=sheet.getLastRowNum(); index>0; index--) {
            var row=sheet.getRow(index);
            if (row!=null) sheet.removeRow(row);
        }
    }

    MockMultipartFile excelFile(String code,Long scope,List<Map<String,Object>> values) throws Exception {
        var definition=excelDatasets.stream().filter(item->item.code().equals(code)).findFirst().orElseThrow();
        byte[] template=excel.template(code,scope),upload;
        try(var workbook=new XSSFWorkbook(new ByteArrayInputStream(template));var output=new ByteArrayOutputStream()) {
            var sheet=workbook.getSheet("Data"); clearTemplateRows(sheet); int rowIndex=1;
            for(var data:values) {
                var row=sheet.createRow(rowIndex++);
                for(int column=0;column<definition.columns().size();column++) {
                    var definitionColumn=definition.columns().get(column);Object value=data.get(definitionColumn.key());if(value==null)continue;
                    if("MONEY".equals(definitionColumn.type())&&value instanceof Number number)row.createCell(column).setCellValue(number.doubleValue());
                    else row.createCell(column).setCellValue(value.toString());
                }
            }
            workbook.write(output);upload=output.toByteArray();
        }
        return new MockMultipartFile("file",code+".xlsx","application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",upload);
    }
    List<String> importExcelRows(String code,Long scope,List<Map<String,Object>> values) throws Exception {
        var preview=excel.preview(code,scope,excelFile(code,scope,values));
        assertTrue(preview.errors().isEmpty(),code+" import errors: "+preview.errors());
        var committed=excel.commit(preview.batchId());assertEquals("COMMITTED",committed.state(),code+" should commit all rows");
        return committed.results();
    }
    Long journal(String event,Long requestId){return tx.execute(s->((Number)em.createNativeQuery("select id from accounting_journals where event_type=:e and request_id=:r").setParameter("e",event).setParameter("r",requestId).getSingleResult()).longValue());}

    private Long paidAdvanceForThresholdTest(String requested, String approvedAmount) {
        Long id = approved(RequestType.ADVANCE, requested, approvedAmount, null, false);
        login("ACCOUNTANT");
        requests.disburse(id, actorId(), new DisburseRequest(PIN, "Issue advance", List.of()));
        return advance(id);
    }

    @Test void minimumRequestAmountAppliesToEachTypeAndToChanges() {
        Long balanceId = paidAdvanceForThresholdTest("2000", null);
        for (var type : RequestType.values()) {
            String role = switch (type) {
                case PROJECT_TOPUP -> "TEAM_LEADER";
                case DEPARTMENT_TOPUP -> "MANAGER";
                default -> "EMPLOYEE";
            };
            login(role);
            boolean proof = type == RequestType.EXPENSE || type == RequestType.REIMBURSE;
            Long source = type == RequestType.REIMBURSE ? balanceId : null;
            var invalid = assertThrows(BaseException.class, () -> create(type, "999", source, proof));
            assertTrue(invalid.getMessage().contains("1.000"), type + " " + invalid.getMessage());
            var accepted = create(type, "1000", source, proof);
            var update = new UpdateRequestRequest();
            update.setAmount(money("999"));
            var invalidEdit = assertThrows(BaseException.class, () -> requests.updateRequest(accepted.getId(), update, actorId()));
            assertTrue(invalidEdit.getMessage().contains("1.000"), type + " " + invalidEdit.getMessage());
            assertMoney("1000", requests.getRequestDetail(accepted.getId(), actorId()).getAmount());
        }
    }

    @Test void minimumRequestAmountExcelReportsInvalidRowAndLeavesBatchUnposted() throws Exception {
        login("EMPLOYEE");
        var description = "Minimum amount Excel " + suffix;
        var invalid = Map.<String,Object>of("type", "ADVANCE", "projectId", projectId, "phaseId", phaseId,
                "categoryId", categoryId, "amount", 999, "description", description);
        var valid = new HashMap<>(invalid);
        valid.put("amount", 1000);
        var preview = excel.preview("requests", null, excelFile("requests", null, List.of(invalid, valid)));
        assertEquals(1, preview.errors().size(), preview.errors().toString());
        assertEquals(2, preview.errors().getFirst().row());
        assertTrue(preview.errors().getFirst().message().contains("1.000"));
        var committed = excel.commit(preview.batchId());
        assertEquals(preview.errors(), committed.errors());
        assertTrue(committed.results().isEmpty());
        long posted = tx.execute(s -> em.createQuery("select count(r) from Request r where r.description=:note", Long.class)
                .setParameter("note", description).getSingleResult());
        assertEquals(0, posted);
    }

    @Test void minimumRequestAmountSettlementRechecksItsFullBalanceOnApprovalAndPosting() {
        Long balanceId = paidAdvanceForThresholdTest("1500", "600");
        assertMoney("600", debt(balanceId));
        login("SECOND");
        var otherEmployee = assertThrows(BaseException.class, () -> create(RequestType.REIMBURSE, "600", balanceId, true));
        assertTrue(otherEmployee.getMessage().contains("đúng nhân viên"));
        login("EMPLOYEE");
        var pending = create(RequestType.REIMBURSE, "600", balanceId, true);
        assertMoney("600", pending.getAdvanceRemainingAmount());
        Long approvedId = approved(RequestType.REIMBURSE, "600", balanceId, true);

        var partial = new ApproveRequestRequest("Partial", money("500"));
        assertThrows(BaseException.class, () -> requests.approveTlRequest(pending.getId(), actorId(), partial));
        login("EMPLOYEE");
        requests.returnAdvanceBalance(balanceId, actorId(), new AdvanceReturnRequest(money("100"), "Actual cash returned", suffix));
        assertMoney("500", requests.getRequestDetail(pending.getId(), actorId()).getAdvanceRemainingAmount());
        login("TEAM_LEADER");
        var staleApproval = assertThrows(BaseException.class, () -> requests.approveTlRequest(pending.getId(), actorId(), partial));
        assertTrue(staleApproval.getMessage().contains("toàn bộ số dư"));
        login("ACCOUNTANT");
        var stalePosting = assertThrows(BaseException.class, () -> requests.disburse(approvedId, actorId(),
                new DisburseRequest(PIN, "Outdated settlement", documents(approvedId, "600"))));
        assertTrue(stalePosting.getMessage().contains("toàn bộ số dư"));
        assertMoney("500", debt(balanceId));
        assertMoney("0", cost());

        login("EMPLOYEE");
        var corrected = new UpdateRequestRequest();
        corrected.setAmount(money("499"));
        assertThrows(BaseException.class, () -> requests.updateRequest(pending.getId(), corrected, actorId()));
        corrected.setAmount(money("500"));
        requests.updateRequest(pending.getId(), corrected, actorId());
        login("TEAM_LEADER");
        requests.approveTlRequest(pending.getId(), actorId(), new ApproveRequestRequest("Full balance", null));
        login("ACCOUNTANT");
        requests.disburse(pending.getId(), actorId(), new DisburseRequest(PIN, "Close advance", documents(pending.getId(), "500")));
        assertNotNull(journal("REIMBURSE_SETTLED", pending.getId()));
        assertMoney("0", debt(balanceId));
        assertMoney("500", cost());
        assertMoney("500", userCash());
        login("EMPLOYEE");
        assertThrows(BaseException.class, () -> create(RequestType.REIMBURSE, "500", balanceId, true));
    }

    @Test void minimumRequestAmountPreservesOlderSmallRequestsAndTheirPartialApprovals() {
        Long balanceId = paidAdvanceForThresholdTest("2000", null);
        login("EMPLOYEE");
        Long id = create(RequestType.REIMBURSE, "1000", balanceId, true).getId();
        // Emulate a pending request submitted before V43 applied the threshold.
        tx.executeWithoutResult(s -> em.createNativeQuery("update requests set amount=400 where id=:id")
                .setParameter("id", id).executeUpdate());
        var update = new UpdateRequestRequest();
        update.setDescription("Corrected legacy note");
        assertEquals("Corrected legacy note", requests.updateRequest(id, update, actorId()).getDescription());
        update.setAmount(money("400.00"));
        assertMoney("400", requests.updateRequest(id, update, actorId()).getAmount());
        update.setAmount(money("350"));
        var invalid = assertThrows(BaseException.class, () -> requests.updateRequest(id, update, actorId()));
        assertTrue(invalid.getMessage().contains("toàn bộ số dư"));

        login("TEAM_LEADER");
        requests.approveTlRequest(id, actorId(), new ApproveRequestRequest("Legacy partial approval", money("200")));
        login("ACCOUNTANT");
        requests.disburse(id, actorId(), new DisburseRequest(PIN, "Legacy receipt", documents(id, "200")));
        assertMoney("1800", debt(balanceId));
        assertMoney("200", cost());
        assertNotNull(journal("REIMBURSE_SETTLED", id));
    }

    @Test void expenseRecognizesCostOnceAndReversalRestoresAllSources() {
        Long id=approved(RequestType.EXPENSE,"1000","100",null,true);login("ACCOUNTANT");
        requests.disburse(id,actorId(),new DisburseRequest(PIN,"Receipt accepted",documents(id,"100")));
        assertEquals(0,cost().compareTo(money("100")));assertEquals(0,userCash().signum());
        requests.payExpense(id,actorId(),new DisburseRequest(PIN,"Refund employee",List.of()));
        assertEquals(0,cost().compareTo(money("100")));assertEquals(0,userCash().compareTo(money("100")));
        var reversed=corrections.reverse(journal("EXPENSE_PAID",id),new ReverseAccountingJournalRequest("Invalid evidence confirmed by accountant",PIN,LocalDate.now(),null));
        assertEquals(2,reversed.size());assertEquals(0,cost().signum());assertEquals(0,userCash().signum());
        assertEquals(RequestStatus.REVERSED,tx.execute(s->em.find(Request.class,id).getStatus()));
        assertEquals(1,corrections.reverse(journal("EXPENSE_PAID",id),new ReverseAccountingJournalRequest("Idempotent retry after timeout",PIN,LocalDate.now(),null)).size());
        login("TEAM_LEADER");
        var history = requests.getTlApprovals(actorId(), RequestType.EXPENSE, RequestStatus.APPROVED_BY_TEAM_LEADER,
                projectId, null, false, 0, 20);
        assertTrue(history.getItems().stream().anyMatch(row -> id.equals(row.getId()) && row.getStatus() == RequestStatus.REVERSED));
    }
    @Test void advanceSettlementReturnAndPayrollKeepCostAndCashSeparate() {
        Long req=approved(RequestType.ADVANCE,"5000",null,false);login("ACCOUNTANT");requests.disburse(req,actorId(),new DisburseRequest(PIN,"Advance",List.of()));Long aid=advance(req);
        assertEquals(0,cost().signum());assertEquals(0,debt(aid).compareTo(money("5000")));
        Long settlement=approved(RequestType.REIMBURSE,"1000",aid,true);login("ACCOUNTANT");requests.disburse(settlement,actorId(),new DisburseRequest(PIN,"Settle receipt",documents(settlement,"1000")));
        var undoAdvance=new ReverseAccountingJournalRequest("Dependent settlement exists",PIN,LocalDate.now(),null);
        assertThrows(BaseException.class,() -> corrections.reverse(journal("ADVANCE_DISBURSED",req),undoAdvance));
        assertEquals(0,cost().compareTo(money("1000")));assertEquals(0,debt(aid).compareTo(money("4000")));assertEquals(0,userCash().compareTo(money("5000")));
        login("EMPLOYEE");var ret=new AdvanceReturnRequest(money("1500"),"Actual cash return","IT-"+suffix);requests.returnAdvanceBalance(aid,actorId(),ret);requests.returnAdvanceBalance(aid,actorId(),ret);
        assertEquals(0,debt(aid).compareTo(money("2500")));assertEquals(0,userCash().compareTo(money("3500")));
        var statement = wallets.getMyTransactions(actorId(), null, null, org.springframework.data.domain.PageRequest.of(0, 10));
        var impacts = statement.getItems().stream()
                .map(entry -> wallets.getMyTransaction(actorId(), entry.getTransactionId()).getWalletImpact().longValueExact())
                .toList();
        assertTrue(impacts.containsAll(List.of(-1500L, 5000L)), "Personal statement details show the returned debit and received advance");
        login("ACCOUNTANT");Long period=tx.execute(s->{var p=PayrollPeriod.builder().periodCode("IT-"+suffix).name("Integration "+suffix).month(1).year(2099).build();em.persist(p);var slip=Payslip.builder().payslipCode("IT-"+suffix).period(p).user(em.find(User.class,actors.get("EMPLOYEE").getId())).baseSalary(money("5000")).build();p.getPayslips().add(slip);em.persist(slip);return p.getId();});
        payroll.autoNetting(period);payroll.runPayroll(period);
        assertThrows(BaseException.class,() -> corrections.reverse(journal("ADVANCE_DISBURSED",req),undoAdvance));
        assertEquals(0,debt(aid).signum());assertEquals(0,userCash().compareTo(money("6000")));assertEquals(0,cost().compareTo(money("1000")));
        assertThrows(BaseException.class,()->payroll.confirmOverwrite(period));assertThrows(BaseException.class,()->payroll.runPayroll(period));
    }
    @Test void payrollReplacementKeepsOriginalReversalAndEffectiveSlipTraceable() {
        login("ACCOUNTANT");
        Long[] source=tx.execute(status->{
            var period=PayrollPeriod.builder().periodCode("REPLACE-"+suffix).name("Replacement fixture "+suffix).month(1).year(2099).build();
            em.persist(period);
            var slip=Payslip.builder().payslipCode("ORIGINAL-"+suffix).period(period)
                    .user(em.find(User.class,actors.get("EMPLOYEE").getId())).baseSalary(money("1000")).build();
            period.getPayslips().add(slip);em.persist(slip);
            return new Long[]{period.getId(),slip.getId()};
        });
        payroll.autoNetting(source[0]);
        payroll.runPayroll(source[0]);
        Long originalJournal=tx.execute(status->((Number)em.createNativeQuery("""
                SELECT id FROM accounting_journals WHERE event_type='PAYROLL_SETTLEMENT' AND source_id=:source
                """).setParameter("source",source[1].toString()).getSingleResult()).longValue());
        var request=new ReplacePayslipRequest(money("1200"),BigDecimal.ZERO,BigDecimal.ZERO,BigDecimal.ZERO,
                "Điều chỉnh dữ liệu lương sai","PAYROLL-EVIDENCE-"+suffix,PIN);

        Long replacementId=payrollReplacement.replace(originalJournal,request);
        Long retriedReplacementId=payrollReplacement.replace(originalJournal,request);

        assertEquals(replacementId,retriedReplacementId,"Retry after a lost response must return the same replacement");
        assertEquals(PayslipStatus.REVERSED,tx.execute(status->em.find(Payslip.class,source[1]).getStatus()));
        var effective=tx.execute(status->em.find(Payslip.class,replacementId));
        assertEquals(PayslipStatus.PAID,effective.getStatus());
        assertEquals(source[1],effective.getReplacesPayslipId());
        assertEquals(0,effective.getFinalNetSalary().compareTo(money("1200")));
        assertEquals(0,userCash().compareTo(money("1200")));
        assertEquals(Long.valueOf(1L),tx.execute(status->em.createQuery("select count(j) from AccountingJournal j where j.eventType='REVERSAL' and j.originalJournalId=:id",Long.class)
                .setParameter("id",originalJournal).getSingleResult()));
        assertEquals(Long.valueOf(1L),tx.execute(status->em.createQuery("select count(j) from AccountingJournal j where j.eventType='PAYROLL_SETTLEMENT' and j.sourceId=:id",Long.class)
                .setParameter("id",replacementId.toString()).getSingleResult()));
    }
    @Test void parallelDisbursementCreatesOnePaymentAndJournal() throws Exception {
        Long req=approved(RequestType.ADVANCE,"1000","100",null,false);ExecutorService executor=Executors.newFixedThreadPool(2);CountDownLatch gate=new CountDownLatch(1);
        Callable<Boolean> action=()->{login("ACCOUNTANT");gate.await();try{requests.disburse(req,actorId(),new DisburseRequest(PIN,"Parallel",List.of()));return true;}catch(BaseException e){return false;}finally{SecurityContextHolder.clearContext();}};
        var a=executor.submit(action);var b=executor.submit(action);gate.countDown();try{assertNotEquals(a.get(30,TimeUnit.SECONDS),b.get(30,TimeUnit.SECONDS));}finally{executor.shutdownNow();}
        assertEquals(0,userCash().compareTo(money("100")));assertNotNull(journal("ADVANCE_DISBURSED",req));
    }
    @Test void excelRejectsFormulaAndCommitsWholeBatchIdempotently() throws Exception {
        login("ADMIN");byte[] template=excel.template("departments",null);byte[] valid;
        try(var book=new XSSFWorkbook(new ByteArrayInputStream(template));var out=new ByteArrayOutputStream()){
            var sheet=book.getSheet("Data"); clearTemplateRows(sheet); var row=sheet.createRow(1);row.createCell(0).setCellValue("EX"+suffix);row.createCell(1).setCellValue("Excel "+suffix);book.write(out);valid=out.toByteArray();
        }
        var preview=excel.preview("departments",null,new MockMultipartFile("file","departments.xlsx","application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",valid));
        assertTrue(preview.errors().isEmpty(),preview.errors().toString());assertEquals("COMMITTED",excel.commit(preview.batchId()).state());assertEquals("COMMITTED",excel.commit(preview.batchId()).state());
        byte[] invalid;try(var book=new XSSFWorkbook(new ByteArrayInputStream(template));var out=new ByteArrayOutputStream()){
            var sheet=book.getSheet("Data"); clearTemplateRows(sheet); var row=sheet.createRow(1);row.createCell(0).setCellFormula("1+1");row.createCell(1).setCellValue("Must not be inserted "+suffix);book.write(out);invalid=out.toByteArray();
        }
        var rejected=excel.preview("departments",null,new MockMultipartFile("file","bad.xlsx","application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",invalid));
        assertFalse(rejected.errors().isEmpty());assertNotEquals("COMMITTED",excel.commit(rejected.batchId()).state());
        login("EMPLOYEE");assertThrows(BaseException.class,()->excel.template("departments",null));
    }
    @Test void excelReallocatesCategoryLimitsInOneAtomicBatch() throws Exception {
        Long second=tx.execute(status->em.createQuery("select c.id from ExpenseCategory c where c.isSystemDefault=true and c.id<>:id",Long.class)
                .setParameter("id",categoryId).setMaxResults(1).getSingleResult());
        login("TEAM_LEADER");byte[] template=excel.template("category-budgets",projectId);byte[] upload;
        try(var book=new XSSFWorkbook(new ByteArrayInputStream(template));var out=new ByteArrayOutputStream()){
            var sheet=book.getSheet("Data"); clearTemplateRows(sheet); var increase=sheet.createRow(1);
            increase.createCell(0).setCellValue(phaseId.toString());increase.createCell(1).setCellValue(second.toString());increase.createCell(2).setCellValue(1000);
            var decrease=sheet.createRow(2);decrease.createCell(0).setCellValue(phaseId.toString());decrease.createCell(1).setCellValue(categoryId.toString());decrease.createCell(2).setCellValue(4000);
            book.write(out);upload=out.toByteArray();
        }
        var preview=excel.preview("category-budgets",projectId,new MockMultipartFile("file","budgets.xlsx",
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",upload));
        assertTrue(preview.errors().isEmpty(),preview.errors().toString());
        assertEquals("COMMITTED",excel.commit(preview.batchId()).state());
        assertEquals(0,tx.execute(s->em.find(PhaseCategoryBudget.class,new PhaseCategoryBudgetId(phaseId,categoryId)).getBudgetLimit()).compareTo(money("4000")));
        assertEquals(0,tx.execute(s->em.find(PhaseCategoryBudget.class,new PhaseCategoryBudgetId(phaseId,second)).getBudgetLimit()).compareTo(money("1000")));
    }
    @Test void everyImportDatasetPreviewsAndCommitsThroughItsOwningRole() throws Exception {
        login("ADMIN");
        assertTrue(importExcelRows("departments",null,List.of(Map.of("code","XL"+suffix,"name","Excel department "+suffix,"totalProjectQuota",10000))).getFirst().startsWith("DEPARTMENT:"));
        Long employeeRole=actors.get("EMPLOYEE").getRole().getId();
        Long importedEmployee=Long.valueOf(importExcelRows("employees",null,List.of(Map.of("fullName","Imported employee "+suffix,"email","excel-employee-"+suffix+"@integration.invalid","roleId",employeeRole,"departmentId",actors.get("EMPLOYEE").getDepartment().getId()))).getFirst().replace("USER:",""));

        login("MANAGER");Long teamLeaderId=actors.get("TEAM_LEADER").getId();
        Long importedProject=Long.valueOf(importExcelRows("projects",null,List.of(Map.of("name","Excel project "+suffix,"description","Isolated Excel import fixture","totalBudget",1000,"teamLeaderId",teamLeaderId))).getFirst().replace("PROJECT:",""));
        login("TEAM_LEADER");
        Long importedPhase=Long.valueOf(importExcelRows("phases",importedProject,List.of(Map.of("name","Excel phase "+suffix,"budgetLimit",800))).getFirst().replace("PHASE:",""));
        assertTrue(importExcelRows("project-members",importedProject,List.of(Map.of("userId",importedEmployee,"position","Engineer"))).getFirst().startsWith("MEMBER:"));
        assertTrue(importExcelRows("category-budgets",importedProject,List.of(Map.of("phaseId",importedPhase,"categoryId",categoryId,"budgetLimit",800))).getFirst().startsWith("BUDGET:"));

        login("ACCOUNTANT");Long payrollPeriod=tx.execute(status->{var period=PayrollPeriod.builder().periodCode("IMPORT-"+suffix).name("Excel import "+suffix).month(10).year(2026).build();em.persist(period);return period.getId();});
        String employeeCode=actors.get("EMPLOYEE").getProfile().getEmployeeCode();
        assertTrue(importExcelRows("payroll",payrollPeriod,List.of(Map.of("employeeCode",employeeCode,"employeeName",actors.get("EMPLOYEE").getFullName(),"baseSalary",1000,"bonus",0,"allowance",0,"deduction",0))).getFirst().startsWith("PAYSLIP:"));
        assertTrue(importExcelRows("bank-statements",null,List.of(Map.of("bankAccount","IFMS-TEST","bankReference","IMPORT-"+suffix,"bookingDate",LocalDate.now(ZoneId.of("Asia/Ho_Chi_Minh")).toString(),"direction","IN","amount",500,"state","PENDING","description","Isolated import fixture"))).getFirst().startsWith("BANK_LINE:"));

        login("EMPLOYEE");
        assertTrue(importExcelRows("requests",null,List.of(Map.of("type","ADVANCE","projectId",projectId,"phaseId",phaseId,"categoryId",categoryId,"amount",1000,"description","Excel request "+suffix))).getFirst().startsWith("REQUEST:"));
        login("EMPLOYEE");assertThrows(BaseException.class,()->excel.template("bank-statements",null));
        login("CFO");assertThrows(BaseException.class,()->excel.template("employees",null));
    }
    @Test void costCountersOnlyReconcileAgainstVerifiedDocumentsAndJournal() {
        Long id=approved(RequestType.EXPENSE,"1000","100",null,true);login("ACCOUNTANT");
        requests.disburse(id,actorId(),new DisburseRequest(PIN,"Receipt accepted",documents(id,"100")));
        assertTrue(costReconciliation.preview(projectId).eligible());
        tx.executeWithoutResult(status->{
            var project=em.find(Project.class,projectId);project.setTotalSpent(money("200"));
            project.setAvailableBudget(project.getAvailableBudget().subtract(money("100")));
            em.find(ProjectPhase.class,phaseId).setCurrentSpent(money("200"));
            em.find(PhaseCategoryBudget.class,new PhaseCategoryBudgetId(phaseId,categoryId)).setCurrentSpent(money("200"));
        });
        var preview=costReconciliation.preview(projectId);
        assertTrue(preview.eligible(),preview.errors().toString());
        assertEquals(0,preview.verifiedCost().compareTo(money("100")));
        assertEquals(0,preview.current().projectCost().compareTo(money("200")));
        var result=costReconciliation.apply(new ReconcileCostCountersRequest(projectId,preview.current().projectCost(),
                preview.current().availableBudget(),preview.verifiedCost(),"Verified source and journal "+suffix,PIN,true));
        assertTrue(result.eligible(),result.errors().toString());assertEquals(0,cost().compareTo(money("100")));
        assertThrows(BaseException.class,()->costReconciliation.apply(new ReconcileCostCountersRequest(projectId,preview.current().projectCost(),
                preview.current().availableBudget(),preview.verifiedCost(),"Stale preview must fail",PIN,true)));
    }
    @Test @Order(Integer.MAX_VALUE) void openingRecordsOnlyLegacyGapAndBlocksLaterAutomaticBackfill() {
        login("ACCOUNTANT");
        tx.executeWithoutResult(status->em.createNativeQuery("UPDATE wallets SET balance=balance+10000000 WHERE owner_type='PROJECT' AND owner_id=:project")
                .setParameter("project",projectId).executeUpdate());
        var preview=opening.preview("PROJECT",projectId);
        assertEquals(0,preview.difference().compareTo(money("10000000")));
        var posted=opening.commit(new OpeningBalanceRequest("PROJECT",projectId,preview.sourceBalance(),preview.recordedBalance(),
                "Legacy balance confirmation "+suffix,PIN,true));
        assertEquals(AccountingJournalEvent.OPENING_BALANCE,posted.eventType());
        Long dept = actors.get("EMPLOYEE").getDepartment().getId();
        LocalDate now = LocalDate.now(ZoneId.of("Asia/Ho_Chi_Minh"));
        assertMoney("10000000",reports.getLedger("PROJECT_WALLET",now,now,null,projectId,dept,null,null,1,20,
                AccountingJournalEvent.OPENING_BALANCE).accounts().getFirst().closingBalance());
        assertMoney("0",reports.getLedger("PROJECT_WALLET",now,now,null,projectId,otherDepartmentId,null,null,1,20,
                AccountingJournalEvent.OPENING_BALANCE).accounts().getFirst().closingBalance());
        try (var workbook = new XSSFWorkbook(new ByteArrayInputStream(excel.export("account-balances",null,
                Map.of("account","PROJECT_WALLET","projectId",projectId.toString(),"departmentId",dept.toString(),
                       "event","OPENING_BALANCE","from",now.toString(),"to",now.toString()))))) {
            assertEquals(10_000_000,workbook.getSheet("Data").getRow(1).getCell(3).getNumericCellValue());
        } catch (IOException error) {
            throw new AssertionError("Read opening-balance workbook", error);
        }
        System.out.printf("A4-OPEN project=%d dept=%d journal=%s opening=10000000%n",projectId,dept,posted.journalCode());
        assertEquals(posted.id(),opening.commit(new OpeningBalanceRequest("PROJECT",projectId,preview.sourceBalance(),preview.recordedBalance(),
                "Idempotent legacy balance confirmation",PIN,true)).id());
        assertThrows(BaseException.class,()->history.preview(new BackfillJournalBatchRequest(List.of(),true)));
    }
    int exportedRows(byte[] bytes) throws Exception {try(var b=new XSSFWorkbook(new ByteArrayInputStream(bytes))){return Integer.parseInt(b.getSheet("ThongTin").getRow(3).getCell(0).getStringCellValue().replace("Số dòng: ",""));}}
    @Test void everyRoleExportMatchesItsCatalogAndContainsOnlyValues() throws Exception {
        tx.executeWithoutResult(status->{
            var period=PayrollPeriod.builder().periodCode("EXCEL-"+suffix).name("Excel export fixture").month(10).year(2026).build();em.persist(period);
            var payslip=Payslip.builder().payslipCode("EXCEL-PS-"+suffix).period(period).user(em.find(User.class,actors.get("EMPLOYEE").getId()))
                    .baseSalary(money("1000")).bonus(money("100")).allowance(money("50")).deduction(money("25")).advanceDeduct(money("0"))
                    .finalNetSalary(money("1125")).status(PayslipStatus.DRAFT).build();period.getPayslips().add(payslip);em.persist(payslip);
        });
        for(String role:List.of("ADMIN","CFO","ACCOUNTANT","MANAGER","TEAM_LEADER","EMPLOYEE")) {
            login(role);
            var catalog=excel.list();
            assertFalse(catalog.isEmpty(),"No export catalog for "+role);
            for(var dataset:catalog) {
                var definition=excelDatasets.stream().filter(item->item.code().equals(dataset.code())).findFirst().orElseThrow();
                var exportColumns=definition.exportColumns();
                Long scope=null;
                if(dataset.scopeLabel()!=null) {
                    var scopes=excel.scopes(dataset.code());
                    assertFalse(scopes.isEmpty(),role+" has no fixture scope for "+dataset.code());
                    scope=((Number)scopes.getFirst().get("id")).longValue();
                }
                byte[] bytes=excel.export(dataset.code(),scope,Map.of());
                try(var workbook=new XSSFWorkbook(new ByteArrayInputStream(bytes))) {
                    var data=workbook.getSheet("Data");
                    assertNotNull(data,role+" / "+dataset.code()+" has no Data sheet");
                    var header=data.getRow(0);
                    assertEquals(exportColumns.size(),header.getLastCellNum(),role+" / "+dataset.code()+" column count");
                    for(int column=0;column<exportColumns.size();column++)
                        assertEquals(exportColumns.get(column).label(),header.getCell(column).getStringCellValue(),role+" / "+dataset.code()+" column "+column);
                    int actualRows=0;Map<String,BigDecimal> expectedTotals=new HashMap<>();
                    for(int row=1;row<=data.getLastRowNum();row++) {
                        var record=data.getRow(row);if(record==null)continue;
                        boolean populated=false;
                        for(int column=0;column<exportColumns.size();column++) {
                            var cell=record.getCell(column);
                            if(cell!=null&&cell.getCellType()!=org.apache.poi.ss.usermodel.CellType.BLANK)populated=true;
                            assertTrue(cell==null||cell.getCellType()!=org.apache.poi.ss.usermodel.CellType.FORMULA,
                                    role+" / "+dataset.code()+" must export values, never formulas");
                        }
                        if(!populated)continue;
                        if(record.getCell(0)!=null&&"TỔNG".equals(record.getCell(0).toString()))continue;
                        for(int column=0;column<exportColumns.size();column++) if("MONEY".equals(exportColumns.get(column).type())) {
                            var cell=record.getCell(column);if(cell==null||cell.getCellType()==org.apache.poi.ss.usermodel.CellType.BLANK)continue;
                            BigDecimal value=cell.getCellType()==org.apache.poi.ss.usermodel.CellType.NUMERIC
                                    ?BigDecimal.valueOf(cell.getNumericCellValue()):new BigDecimal(cell.getStringCellValue());
                            expectedTotals.merge(exportColumns.get(column).key(),value,BigDecimal::add);
                        }
                        actualRows++;
                    }
                    assertEquals(exportedRows(bytes),actualRows,role+" / "+dataset.code()+" metadata row count");
                    if(actualRows>0&&!expectedTotals.isEmpty()) {
                        var total=data.getRow(actualRows+2);assertNotNull(total,role+" / "+dataset.code()+" missing totals row");
                        assertEquals("TỔNG",total.getCell(0).getStringCellValue(),role+" / "+dataset.code()+" totals label");
                        for(var entry:expectedTotals.entrySet()) {
                            int column=java.util.stream.IntStream.range(0,exportColumns.size()).filter(index->exportColumns.get(index).key().equals(entry.getKey())).findFirst().orElseThrow();
                            var cell=total.getCell(column);BigDecimal actual=cell.getCellType()==org.apache.poi.ss.usermodel.CellType.NUMERIC
                                    ?BigDecimal.valueOf(cell.getNumericCellValue()):new BigDecimal(cell.getStringCellValue());
                            assertEquals(0,entry.getValue().compareTo(actual),role+" / "+dataset.code()+" total for "+entry.getKey());
                        }
                    }
                }
            }
        }
    }
    @Test void accountEventAndJournalRequestFiltersMatchExport() throws Exception {
        Long id=approved(RequestType.EXPENSE,"1000","100",null,true);login("ACCOUNTANT");requests.disburse(id,actorId(),new DisburseRequest(PIN,"Verified",documents(id,"100")));
        Long ar=approved(RequestType.ADVANCE,"1000","400",null,false);login("ACCOUNTANT");requests.disburse(ar,actorId(),new DisburseRequest(PIN,"Advance",List.of()));
        var filtered=reports.getLedger(null,null,null,null,projectId,null,null,null,1,20,AccountingJournalEvent.EXPENSE_VERIFIED);
        assertEquals(0,filtered.totalDebit().compareTo(money("100")));
        var filter=Map.of("account","PROJECT_EXPENSE","projectId",projectId.toString(),"event","EXPENSE_VERIFIED");
        try(var b=new XSSFWorkbook(new ByteArrayInputStream(excel.export("account-balances",null,filter)))){assertEquals(100.0,b.getSheet("Data").getRow(1).getCell(3).getNumericCellValue());}
        assertEquals(2,exportedRows(excel.export("journals",null,Map.of("requestId",id.toString(),"event","EXPENSE_VERIFIED"))));
        assertEquals(0,journalService.getBudgetPage(suffix,1,1).getItems().getFirst().recognizedExpense().compareTo(money("100")));
        assertEquals(1,journalService.getOutstandingPage(actors.get("EMPLOYEE").getFullName(),1,1).getTotal());
        login("MANAGER");
        try(var b=new XSSFWorkbook(new ByteArrayInputStream(excel.export("project-cost-details",null,Map.of("projectId",projectId.toString()))))){assertEquals(100.0,b.getSheet("Data").getRow(1).getCell(4).getNumericCellValue());assertEquals(100.0,b.getSheet("Data").getRow(1).getCell(5).getNumericCellValue());}
        assertEquals(1,exportedRows(excel.export("department-budgets",null,Map.of())));
        assertTrue(exportedRows(excel.export("department-employees",null,Map.of()))>0);
        Long ownFunding=tx.execute(status->em.createQuery("select r.id from Request r where r.type='DEPARTMENT_TOPUP' and r.requester.id=:id",Long.class).setParameter("id",actors.get("MANAGER").getId()).getSingleResult());
        assertEquals(1,lookups.find("request",null,ownFunding,null,1,20).getTotal());
        try(var b=new XSSFWorkbook(new ByteArrayInputStream(excel.export("managed-requests",null,Map.of())))){boolean found=false;for(var row:b.getSheet("Data"))if(row.getRowNum()>0&&row.getCell(1)!=null&&"DEPARTMENT_TOPUP".equals(row.getCell(1).toString()))found=true;assertTrue(found);}
        login("ACCOUNTANT");
        tx.executeWithoutResult(status->{for(int n=0;n<2;n++){var p=Project.builder().projectCode("PG"+suffix+n).name("Paging "+suffix).department(em.find(Department.class,actors.get("MANAGER").getDepartment().getId())).manager(em.find(User.class,actors.get("MANAGER").getId())).build();em.persist(p);wallets.createWallet(WalletOwnerType.PROJECT,p.getId());}});
        var first=journalService.getBudgetPage("Paging "+suffix,1,1);var second=journalService.getBudgetPage("Paging "+suffix,2,1);assertEquals(2,first.getTotal());assertNotEquals(first.getItems().getFirst().projectId(),second.getItems().getFirst().projectId());
        login("CFO");assertEquals(1,exportedRows(excel.export("bank-reconciliation-summary",null,Map.of())));
    }
    @Test void scopedLookupsAndExportsCannotWidenEmployeeManagerOrLeaderScope() throws Exception {
        User self=actors.get("EMPLOYEE");
        User other=tx.execute(status->{var u=User.builder().email("other."+suffix+"@integration.invalid").fullName("Other "+suffix).password(passwords.encode("FixtureOnly!2026")).role(em.find(Role.class,self.getRole().getId())).department(em.find(Department.class,self.getDepartment().getId())).status(UserStatus.ACTIVE).isFirstLogin(false).build();u.setProfile(UserProfile.builder().user(u).employeeCode("OT"+suffix).build());u.setSecuritySettings(UserSecuritySettings.builder().user(u).transactionPin(passwords.encode(PIN)).build());em.persist(u);wallets.createWallet(WalletOwnerType.USER,u.getId());em.persist(ProjectMember.builder().id(new ProjectMemberId(projectId,u.getId())).project(em.find(Project.class,projectId)).user(u).projectRole(ProjectRole.MEMBER).build());return u;});
        actors.put("EMPLOYEE",other);Long request=approved(RequestType.ADVANCE,"1000","200",null,false);login("ACCOUNTANT");requests.disburse(request,actorId(),new DisburseRequest(PIN,"Other employee advance",List.of()));actors.put("EMPLOYEE",self);
        login("EMPLOYEE");assertEquals(0,exportedRows(excel.export("advance-balances",null,Map.of("employeeId",other.getId().toString()))));assertEquals(0,lookups.find("employee",null,other.getId(),null,1,20).getTotal());
        Long[] foreign=tx.execute(status->{var d=Department.builder().code("F"+suffix).name("Foreign "+suffix).build();em.persist(d);var p=Project.builder().projectCode("FP"+suffix).name("Foreign project "+suffix).department(d).manager(em.find(User.class,actors.get("MANAGER").getId())).build();em.persist(p);wallets.createWallet(WalletOwnerType.PROJECT,p.getId());em.find(Request.class,request).setProject(p);em.find(User.class,other.getId()).setDepartment(d);return new Long[]{d.getId(),p.getId()};});
        login("MANAGER");assertEquals(0,exportedRows(excel.export("advance-balances",null,Map.of("departmentId",foreign[0].toString()))));assertEquals(0,exportedRows(excel.export("department-employees",null,Map.of("departmentId",foreign[0].toString()))));assertEquals(0,lookups.find("project",null,foreign[1],null,1,20).getTotal());
        login("TEAM_LEADER");assertEquals(0,exportedRows(excel.export("advance-balances",null,Map.of("projectId",foreign[1].toString()))));assertEquals(0,lookups.find("project",null,foreign[1],null,1,20).getTotal());assertTrue(lookups.find("employee",self.getFullName(),null,null,1,20).getItems().stream().anyMatch(o->o.id().equals(self.getId())));
        login("CFO");assertEquals(1,exportedRows(excel.export("advance-balances",null,Map.of("projectId",foreign[1].toString()))));
        assertEquals(1,lookups.find("phase",null,phaseId,projectId,1,20).getTotal());assertEquals(1,lookups.find("category",null,categoryId,phaseId,1,20).getTotal());
    }
    @Test void auditExportUsesSameActorActionAndDateFiltersAcrossAllPages() throws Exception {
        tx.executeWithoutResult(status->{for(int n=0;n<25;n++)em.persist(com.mkwang.backend.modules.audit.entity.AuditLog.builder().actor(em.find(User.class,actors.get("EMPLOYEE").getId())).traceId(UUID.randomUUID().toString()).action(com.mkwang.backend.modules.audit.entity.AuditAction.UPDATE).entityName("ReviewFixture").entityId(suffix+"-"+n).build());});
        login("ADMIN");String actor=actors.get("EMPLOYEE").getFullName();
        var page=audits.getAuditLogs(null,actor,com.mkwang.backend.modules.audit.entity.AuditAction.UPDATE,null,LocalDate.now(),LocalDate.now(),1,10);
        assertEquals(25,page.getTotal());assertEquals(10,page.getItems().size());
        assertEquals(25,exportedRows(excel.export("audit-history",null,Map.of("actor",actor,"action","UPDATE","from",LocalDate.now().toString(),"to",LocalDate.now().toString()))));
        assertEquals(0,exportedRows(excel.export("audit-history",null,Map.of("actor",actor,"action","DELETE"))));assertFalse(excel.exportHistory().isEmpty());
    }
    @Test void reconciliationCandidatesExecuteOnPostgresAndFindUnmatchedMovement(){
        login("CFO");var transfer=wallets.systemTopup(money("123"),"UNMATCH-"+suffix,"Isolated fixture");
        Long line=bankEvidence.importLine("IFMS-TEST","CAND-"+suffix,LocalDate.now(),"IN",money("123"),"BOOKED","fixture",actorId(),null);
        assertTrue(bankEvidence.candidates(line,null,null,null,1,20).getItems().stream().anyMatch(row->row.id().equals(transfer.getId())));
    }
    @Test void concurrentFailedPinsAreCountedWithoutLostUpdates() throws Exception {
        login("ACCOUNTANT");Long user=actorId();ExecutorService executor=Executors.newFixedThreadPool(5);CountDownLatch gate=new CountDownLatch(1);var futures=new ArrayList<Future<?>>();
        for(int n=0;n<5;n++)futures.add(executor.submit(()->{login("ACCOUNTANT");try{gate.await();profiles.verifyMyPin(user,new com.mkwang.backend.modules.profile.dto.request.VerifyMyPinRequest("99999"));}catch(com.mkwang.backend.common.exception.LockedException expected){}catch(InterruptedException e){Thread.currentThread().interrupt();}finally{SecurityContextHolder.clearContext();}}));
        gate.countDown();try{for(var f:futures)f.get(30,TimeUnit.SECONDS);}finally{executor.shutdownNow();}
        assertEquals(Integer.valueOf(5),tx.<Integer>execute(status->em.find(UserSecuritySettings.class,user).getRetryCount()));assertTrue(Boolean.TRUE.equals(tx.<Boolean>execute(status->em.find(UserSecuritySettings.class,user).isPinLocked())));
    }
    @Test void currentAccountingMonthCannotClose(){login("ACCOUNTANT");String month=YearMonth.now(ZoneId.of("Asia/Ho_Chi_Minh")).toString();assertFalse(periods.previewClose(month).eligible());assertThrows(BaseException.class,()->periods.close(month,"Current month cannot close",true));}

    @Test void closingPeriodSerializesWithJournalWritersAndBlocksLatePosting() throws Exception {
        String period="1900-01";
        ExecutorService executor=Executors.newFixedThreadPool(2);
        CountDownLatch lockHeld=new CountDownLatch(1);
        CountDownLatch releaseLock=new CountDownLatch(1);
        CountDownLatch closeStarted=new CountDownLatch(1);
        Future<?> lockHolder=null;
        Future<?> closeFuture=null;
        try {
            lockHolder=executor.submit(()->tx.executeWithoutResult(status->{
                insertFixtureJournal(period);
                em.flush(); // The journal INSERT trigger now owns the period lock.
                lockHeld.countDown();
                try {
                    if(!releaseLock.await(10,TimeUnit.SECONDS))throw new AssertionError("Timed out holding the accounting period lock");
                } catch(InterruptedException error) {
                    Thread.currentThread().interrupt();
                    throw new IllegalStateException(error);
                }
                status.setRollbackOnly(); // The writer leaves no invalid historical source behind.
            }));
            assertTrue(lockHeld.await(5,TimeUnit.SECONDS),"The journal writer must acquire the period lock");

            closeFuture=executor.submit(()->{
                login("ACCOUNTANT");
                closeStarted.countDown();
                try { periods.close(period,"Concurrent close regression",true); }
                finally { SecurityContextHolder.clearContext(); }
            });
            assertTrue(closeStarted.await(5,TimeUnit.SECONDS));
            Thread.sleep(250);
            assertFalse(closeFuture.isDone(),"Closing must wait while a journal writer owns the same period lock");

            releaseLock.countDown();
            lockHolder.get(10,TimeUnit.SECONDS);
            closeFuture.get(10,TimeUnit.SECONDS);
            login("ACCOUNTANT");
            Boolean isClosed=tx.execute(status->periods.previewClose(period).blockingIssues().contains("Kỳ đã được đóng trước đó"));
            assertTrue(Boolean.TRUE.equals(isClosed));

            RuntimeException rejected=assertThrows(RuntimeException.class,()->tx.executeWithoutResult(status->{
                insertFixtureJournal(period);
                em.flush();
            }));
            assertTrue(rootCauseMessage(rejected).contains("Accounting period is closed"),rootCauseMessage(rejected));
        } finally {
            releaseLock.countDown();
            if(lockHolder!=null)lockHolder.get(10,TimeUnit.SECONDS);
            if(closeFuture!=null)closeFuture.get(10,TimeUnit.SECONDS);
            executor.shutdownNow();
            tx.executeWithoutResult(status->em.createNativeQuery("DELETE FROM accounting_periods WHERE period=:period")
                    .setParameter("period",period).executeUpdate());
            SecurityContextHolder.clearContext();
        }
    }

    private void insertFixtureJournal(String period) {
        var journal=AccountingJournal.builder().journalCode("JRN-CLOSED-"+UUID.randomUUID().toString().substring(0,12))
                .eventType(AccountingJournalEvent.ADVANCE_DISBURSED).postingDate(YearMonth.parse(period).atDay(15))
                .postingPeriod(period).description("Period lock regression")
                .sourceType("REQUEST").sourceId("rollback-writer-fixture").totalAmount(money("100"))
                .sourceSnapshot("{}").createdAt(Instant.now()).build();
        journal.getLines().add(AccountingJournalLine.builder().journal(journal).lineNumber(1)
                .accountCode("ADVANCE_RECEIVABLE").accountName("Tạm ứng nhân viên chưa quyết toán")
                .debitAmount(money("100")).creditAmount(BigDecimal.ZERO).effectDescription("Closed period regression").build());
        journal.getLines().add(AccountingJournalLine.builder().journal(journal).lineNumber(2)
                .accountCode("PROJECT_WALLET").accountName("Tiền trong ví dự án")
                .debitAmount(BigDecimal.ZERO).creditAmount(money("100")).effectDescription("Closed period regression").build());
        em.persist(journal);
    }

    private String rootCauseMessage(Throwable error) {
        Throwable current=error;
        while(current.getCause()!=null)current=current.getCause();
        return current.getMessage()==null?current.toString():current.getMessage();
    }

    @Test void closePreviewValidatesSourcesAndPaginatesIssues() {
        login("ACCOUNTANT");
        String sourceId="invalid-source-"+UUID.randomUUID();
        String period=YearMonth.now(ZoneId.of("Asia/Ho_Chi_Minh")).toString();
        var before=periods.previewClose(period,1,100);
        var carryBefore=before.carryForwardNotes();
        bankEvidence.importLine("FOREIGN-TEST","CLOSE-FOREIGN-"+suffix,LocalDate.now(ZoneId.of("Asia/Ho_Chi_Minh")),"IN",money("100"),"PENDING","outside the confirmed company account",actorId(),null);
        assertEquals(carryBefore,periods.previewClose(period).carryForwardNotes(),"A pending statement for another bank account must not appear as a company carry-forward");
        tx.executeWithoutResult(status->{
            var journal=AccountingJournal.builder().journalCode("JRN-TEST-"+UUID.randomUUID().toString().substring(0,12))
                    .eventType(AccountingJournalEvent.ADVANCE_DISBURSED).postingDate(LocalDate.now(ZoneId.of("Asia/Ho_Chi_Minh")))
                    .postingPeriod(period).description("Invalid source fixture for close preview")
                    .sourceType("REQUEST").sourceId(sourceId).totalAmount(money("100"))
                    .sourceSnapshot("{}").createdAt(Instant.now()).build();
            journal.getLines().add(AccountingJournalLine.builder().journal(journal).lineNumber(1)
                    .accountCode("ADVANCE_RECEIVABLE").accountName("Tạm ứng nhân viên chưa quyết toán")
                    .debitAmount(money("100")).creditAmount(BigDecimal.ZERO).effectDescription("Test source validation").build());
            journal.getLines().add(AccountingJournalLine.builder().journal(journal).lineNumber(2)
                    .accountCode("PROJECT_WALLET").accountName("Tiền trong ví dự án")
                    .debitAmount(BigDecimal.ZERO).creditAmount(money("100")).effectDescription("Test source validation").build());
            em.persist(journal);
        });

        var first=periods.previewClose(period,1,1);
        assertFalse(first.eligible());
        assertTrue(first.missingSourceCount()>=1);
        assertTrue(first.invalidSourceLinkCount()>=1);
        assertTrue(first.sourceAmountMismatchCount()>=1);
        assertEquals(before.issueTotal()+3,first.issueTotal());
        assertEquals(1,first.issues().size());
        assertThrows(BaseException.class,()->periods.previewClose(period,1,101));
        var next=periods.previewClose(period,2,1);
        assertEquals(2,next.issuePage());
        assertEquals(1,next.issues().size());
    }

    @Test void topupCandidatesPageBeyond500AndRespectFiltersAndAccount(){
        login("CFO");Long actor=actorId();String prefix="PAGED-"+suffix+"-";LocalDate date=LocalDate.of(2020,1,2);
        tx.executeWithoutResult(status->em.createNativeQuery("""
            INSERT INTO bank_statement_lines(bank_account,bank_reference,booking_date,direction,amount,state,imported_by)
            SELECT 'IFMS-TEST',concat(:prefix,n),CAST(:date AS date),'IN',777,'BOOKED',:actor FROM generate_series(1,501) n
            """).setParameter("prefix",prefix).setParameter("date",date).setParameter("actor",actor).executeUpdate());
        bankEvidence.importLine("FOREIGN-TEST",prefix+"FOREIGN",date,"IN",money("777"),"BOOKED","foreign",actor,null);
        bankEvidence.importLine("IFMS-TEST",prefix+"PENDING",date,"IN",money("777"),"PENDING","pending",actor,null);
        var last=bankEvidence.topupCandidates(prefix,date,date,money("777"),26,20);
        assertEquals(501,last.getTotal());assertEquals(26,last.getTotalPages());assertEquals(1,last.getItems().size());
        assertEquals(1,bankEvidence.topupCandidates(prefix+"501",date,date,money("777"),1,20).getTotal());
        assertEquals(0,bankEvidence.topupCandidates(prefix,date.plusDays(1),null,money("777"),1,20).getTotal());
        assertEquals(0,bankEvidence.topupCandidates(prefix,date,date,money("778"),1,20).getTotal());
        assertThrows(BaseException.class,()->bankEvidence.topupCandidates(null,date.plusDays(1),date,null,1,20));
        assertThrows(BaseException.class,()->bankEvidence.topupCandidates(null,null,null,null,0,20));
        login("EMPLOYEE");assertThrows(org.springframework.security.access.AccessDeniedException.class,()->bankEvidence.topupCandidates(null,null,null,null,1,20));
    }
    @Test void matchingPagesFilterSignedMovementBeforePagination(){
        login("CFO");String prefix="MATCH-"+suffix;Long actor=actorId();
        var ids=new ArrayList<Long>();for(int n=0;n<23;n++)ids.add(wallets.systemTopup(money("321"),prefix+n,"fixture").getId());
        Long line=bankEvidence.importLine("IFMS-TEST",prefix,LocalDate.now(),"IN",money("321"),"BOOKED","fixture",actor,null);
        String code=tx.execute(status->em.find(com.mkwang.backend.modules.wallet.entity.Transaction.class,ids.getFirst()).getTransactionCode());
        var second=bankEvidence.candidates(line,null,null,null,2,20);assertTrue(second.getTotal()>=23);assertFalse(second.getItems().isEmpty());
        assertEquals(1,bankEvidence.candidates(line,code,LocalDate.now(),LocalDate.now(),1,20).getTotal());
        bankEvidence.confirmMatch(line,ids.getFirst(),"Checked evidence");
        assertEquals(0,bankEvidence.candidates(line,code,null,null,1,20).getTotal());
        Long out=bankEvidence.importLine("IFMS-TEST",prefix+"OUT",LocalDate.now(),"OUT",money("321"),"BOOKED","fixture",actor,null);
        assertEquals(0,bankEvidence.candidates(out,code,null,null,1,20).getTotal());
        Long foreign=bankEvidence.importLine("FOREIGN-TEST",prefix,LocalDate.now(),"IN",money("321"),"BOOKED","fixture",actor,null);
        assertThrows(BaseException.class,()->bankEvidence.candidates(foreign,null,null,null,1,20));
    }


    private void assertMoney(String expected, BigDecimal actual) {
        assertEquals(0,money(expected).compareTo(actual),() -> expected + " != " + actual);
    }

    private void companyCash(String amount) {
        login("CFO");
        Long proof=bankEvidence.importLine("IFMS-TEST","REVIEW-"+UUID.randomUUID(),LocalDate.now(),
                "IN",money(amount),"BOOKED","isolated review funds",actorId(),null);
        var topup = new SystemTopupRequest(); topup.setAmount(money(amount)); topup.setBankEvidenceId(proof);
        fund.topup(topup);
    }

    private Long departmentFunding(String amount) {
        companyCash(amount);
        login("MANAGER");
        long requestId = create(RequestType.DEPARTMENT_TOPUP,amount,null,false).getId();
        login("CFO");
        requests.approveCfoRequest(requestId,actorId(),new ApproveRequestRequest("review",null));
        return requestId;
    }

    private Long projectFunding(String amount,String budget) {
        tx.executeWithoutResult(status -> {
            em.find(Project.class,projectId).setTotalBudget(money(budget));
            em.find(ProjectPhase.class,phaseId).setBudgetLimit(money(budget));
            em.find(PhaseCategoryBudget.class,new PhaseCategoryBudgetId(phaseId,categoryId)).setBudgetLimit(money(budget));
        });
        login("TEAM_LEADER");
        var request = create(RequestType.PROJECT_TOPUP,amount,null,false);
        login("MANAGER");
        requests.approveManagerRequest(request.getId(),actorId(),new ApproveRequestRequest("review",null));
        return request.getId();
    }

    @Test void cachedReceiptRemainsTraceableOnBothRequestsAfterReload() {
        login("EMPLOYEE");
        long employee = actorId();
        long scanId = tx.execute(status -> {
            var scan = DocumentExtraction.builder().userId(employee).fileHash(suffix)
                    .fileName("receipt.pdf").mimeType("application/pdf").provider("fixture")
                    .vendorName("Fixture vendor").invoiceNumber(suffix).currency("VND")
                    .totalAmount(money("1000")).warnings("[]").build();
            em.persist(scan);
            return scan.getId();
        });
        List<Long> ids = new ArrayList<>();
        for (String amount : List.of("1000", "1200")) {
            var body = new CreateRequestRequest();
            body.setType(RequestType.EXPENSE);
            body.setAmount(money(amount));
            body.setDescription("Cached receipt " + suffix);
            body.setProjectId(projectId);
            body.setPhaseId(phaseId);
            body.setCategoryId(categoryId);
            var attachment = new AttachmentRequest();
            attachment.setFileName("receipt.pdf");
            attachment.setFileType("application/pdf");
            attachment.setCloudinaryPublicId("fixture/" + UUID.randomUUID());
            attachment.setUrl("https://integration.invalid/receipt.pdf");
            attachment.setSize(100L);
            attachment.setExtractionId(scanId);
            body.setAttachments(List.of(attachment));
            ids.add(requests.createRequest(body, employee).getId());
        }
        var original = requests.getRequestDetail(ids.getFirst(), employee).getAttachments().getFirst();
        var reused = requests.getRequestDetail(ids.getLast(), employee).getAttachments().getFirst();
        assertEquals(original.getFileId(), original.getReceiptScan().fileId());
        assertEquals(reused.getFileId(), reused.getReceiptScan().fileId());
        assertNotEquals(original.getFileId(), reused.getFileId());
        assertEquals(suffix, original.getReceiptScan().invoiceNumber());
        assertEquals(suffix, reused.getReceiptScan().invoiceNumber());
        assertTrue(original.getReceiptScan().warnings().isEmpty());
        assertTrue(reused.getReceiptScan().warnings().containsAll(List.of("RECEIPT_REUSED", "RECEIPT_AMOUNT_MISMATCH")));
        var correction = new UpdateRequestRequest();
        correction.setAmount(money("1000"));
        requests.updateRequest(ids.getLast(), correction, employee);
        var corrected = requests.getRequestDetail(ids.getLast(), employee).getAttachments().getFirst();
        assertEquals(reused.getFileId(), corrected.getFileId());
        assertEquals(List.of("RECEIPT_REUSED"), corrected.getReceiptScan().warnings());
    }

    @Test void reviewA2FundingAndCommitment() {
        long deptAllocation = departmentFunding("100000000");
        long dept = actors.get("MANAGER").getDepartment().getId();
        assertMoney("100000000",departments.getBudgetSnapshot(dept)[1]);
        long projectAllocation = projectFunding("20000000","100000000");
        assertMoney("80000000",departments.getBudgetSnapshot(dept)[1]);
        login("ACCOUNTANT");
        var reverse = new ReverseAccountingJournalRequest("Review reverse unused allocation",PIN,LocalDate.now(),null);
        assertThrows(BaseException.class,() -> corrections.reverse(journal("DEPARTMENT_ALLOCATION",deptAllocation),reverse));
        var journal = corrections.reverse(journal("PROJECT_ALLOCATION",projectAllocation),reverse).getFirst();
        corrections.reverse(journal("PROJECT_ALLOCATION",projectAllocation),reverse);
        assertMoney("100000000",departments.getBudgetSnapshot(dept)[1]);
        assertMoney("100000000",wallets.getWallet(WalletOwnerType.DEPARTMENT,dept).getBalance());
        var deptReverse = corrections.reverse(journal("DEPARTMENT_ALLOCATION",deptAllocation),reverse).getFirst();
        assertMoney("0",departments.getBudgetSnapshot(dept)[1]);
        System.out.printf("A2-ALLOC request=%d reversal=%s, department request=%d reversal=%s, available=100000000/80000000/100000000/0%n",
                projectAllocation,journal.journalCode(),deptAllocation,deptReverse.journalCode());

        departmentFunding("99995000"); projectFunding("99995000","100000000");
        Long advanceRequest = approved(RequestType.ADVANCE,"30000000",null,false);
        login("ACCOUNTANT"); requests.disburse(advanceRequest,actorId(),new DisburseRequest(PIN,"Review advance",List.of()));
        var held = approved(RequestType.EXPENSE,"20000000",null,true);
        login("MANAGER");
        var project = managerProjects.getDepartmentProjectDetail(actorId(),projectId);
        assertMoney("50000000",project.commitmentAvailable());
        assertMoney("20000000",project.reservedForRequests());
        assertMoney("30000000",project.outstandingAdvances());
        tx.executeWithoutResult(status -> {
            em.find(ProjectPhase.class,phaseId).setBudgetLimit(money("55000000"));
            em.find(PhaseCategoryBudget.class,new PhaseCategoryBudgetId(phaseId,categoryId)).setBudgetLimit(money("51000000"));
        });
        login("EMPLOYEE");
        assertThrows(BaseException.class,() -> create(RequestType.ADVANCE,"2000000",null,false));
        tx.executeWithoutResult(status -> {
            em.find(ProjectPhase.class,phaseId).setBudgetLimit(money("50000000"));
            em.find(PhaseCategoryBudget.class,new PhaseCategoryBudgetId(phaseId,categoryId)).setBudgetLimit(money("55000000"));
        });
        assertThrows(BaseException.class,() -> create(RequestType.ADVANCE,"1000",null,false));
        System.out.printf("A2-EXPOSURE project=%d held=%d advance=%d available=50000000%n",projectId,held,advanceRequest);

        companyCash("2000000");
        login("MANAGER");
        var allocationA=create(RequestType.DEPARTMENT_TOPUP,"1000000",null,false).getId();
        var allocationB=create(RequestType.DEPARTMENT_TOPUP,"1000000",null,false).getId();
        var gate=new CountDownLatch(1);
        try(var executor=Executors.newFixedThreadPool(2)) {
            var approvals=List.of(allocationA,allocationB).stream().map(id -> executor.submit(() -> {
                login("CFO");
                try {
                    if (!gate.await(5,TimeUnit.SECONDS)) throw new AssertionError("Concurrent approval gate timed out");
                    requests.approveCfoRequest(id,actorId(),new ApproveRequestRequest("Parallel department approval",null));
                } catch(InterruptedException error) {
                    Thread.currentThread().interrupt();
                    throw new AssertionError(error);
                } finally {
                    SecurityContextHolder.clearContext();
                }
            })).toList();
            gate.countDown();
            for(var future:approvals) future.get(20,TimeUnit.SECONDS);
        } catch(ExecutionException | InterruptedException | TimeoutException error) {
            throw new AssertionError("Both approvals must commit",error);
        }
        assertMoney("2000000",departments.getBudgetSnapshot(dept)[1]);
        assertMoney("2000000",wallets.getWallet(WalletOwnerType.DEPARTMENT,dept).getBalance());
        System.out.printf("A2-PARALLEL department=%d requests=%d/%d available=2000000%n",dept,allocationA,allocationB);
    }

    @Test void reviewA3DisbursementReversalAndRealReturn() {
        departmentFunding("10000000"); projectFunding("10000000","10005000");
        var original = approved(RequestType.ADVANCE,"5000000",null,false);
        login("ACCOUNTANT"); var disbursement = new DisburseRequest(PIN,"Review advance",List.of());
        requests.disburse(original,actorId(),disbursement);
        long balance = advance(original);
        var undo = new ReverseAccountingJournalRequest("Review reverse undrawn advance",PIN,LocalDate.now(),null);
        var reversal = corrections.reverse(journal("ADVANCE_DISBURSED",original),undo).getFirst();
        assertEquals(reversal.id(),corrections.reverse(journal("ADVANCE_DISBURSED",original),undo).getFirst().id());
        assertMoney("0",userCash()); assertMoney("0",debt(balance));
        tx.executeWithoutResult(status -> {
            var item = em.find(AdvanceBalance.class,balance);
            assertMoney("0",item.getCashReturnedAmount());
            assertMoney("5000000",item.getDisbursementReversedAmount());
        });
        var other = approved(RequestType.ADVANCE,"5000000",null,false);
        login("ACCOUNTANT"); requests.disburse(other,actorId(),disbursement);
        var returned = advance(other);
        login("EMPLOYEE"); requests.returnAdvanceBalance(returned,actorId(),new AdvanceReturnRequest(money("5000000"),"Review return",suffix));
        tx.executeWithoutResult(status -> {
            var item = em.find(AdvanceBalance.class,returned);
            assertMoney("5000000",item.getCashReturnedAmount());
            assertMoney("0",item.getDisbursementReversedAmount());
        });
        tx.executeWithoutResult(status -> {
            em.createNativeQuery("""
                    UPDATE advance_balances SET cash_returned_amount=original_amount,disbursement_reversed_amount=0
                    WHERE id=:id
                    """).setParameter("id",balance).executeUpdate();
            var legacy=em.find(AdvanceBalance.class,balance);
            assertMoney("0",legacy.getCashReturnedAmount());
            assertMoney("5000000",legacy.getDisbursementReversedAmount());
            status.setRollbackOnly();
        });
        System.out.printf("A3-REV request=%d advance=%d reversal=%s; actual return request=%d advance=%d%n",
                original,balance,reversal.journalCode(),other,returned);
    }

    @Test void reviewA4SeparateEventsAndRecheckClosedPeriod() {
        departmentFunding("5000000"); projectFunding("5000000","5005000");
        var requestId = approved(RequestType.EXPENSE,"5000000",null,true);
        login("ACCOUNTANT");
        var october = LocalDate.of(2024,10,31); var november = october.plusDays(2);
        tx.executeWithoutResult(status -> {
            var request = em.find(Request.class,requestId);
            request.setStatus(RequestStatus.PAID); request.setPaidAt(november.atTime(12,0));
            wallets.unlockFunds(WalletOwnerType.PROJECT,projectId,request.releaseReservation());
            wallets.transfer(WalletOwnerType.PROJECT,projectId,WalletOwnerType.USER,request.getRequester().getId(),
                    money("5000000"),TransactionType.REQUEST_PAYMENT,ReferenceType.REQUEST,requestId,"Historical test transfer");
        });
        var verification = new BackfillJournalBatchRequest.OperationRequest(AccountingJournalEvent.EXPENSE_VERIFIED,
                requestId,october,october,"October verification evidence",documents(requestId,"5000000"),List.of());
        var payment = new BackfillJournalBatchRequest.OperationRequest(AccountingJournalEvent.EXPENSE_PAID,
                requestId,november,november,"November payment evidence",List.of(),List.of());
        var both = new BackfillJournalBatchRequest(List.of(payment,verification),true);
        assertTrue(history.preview(both).eligible(),() -> history.preview(both).errors().toString());
        tx.executeWithoutResult(status -> {
            em.createNativeQuery("INSERT INTO accounting_periods(period,closed) VALUES ('2024-11',true)").executeUpdate();
            assertFalse(history.preview(both).eligible());
            var rejected = history.commit(both);
            assertFalse(rejected.eligible()); assertTrue(rejected.errors().getFirst().contains("2024-11"));
            assertEquals(0L,em.createQuery("select count(j) from AccountingJournal j where j.requestId=:id",Long.class)
                    .setParameter("id",requestId).getSingleResult());
            status.setRollbackOnly();
        });
        tx.executeWithoutResult(status -> {
            var verificationOnly = new BackfillJournalBatchRequest(List.of(verification),true);
            assertTrue(history.commit(verificationOnly).eligible());
            var missingPayment = periods.previewClose("2024-11",1,100);
            assertTrue(missingPayment.issues().stream().anyMatch(issue -> issue.code().equals("MISSING_JOURNAL")
                    && issue.eventType().equals("EXPENSE_PAID") && issue.sourceId().equals(requestId.toString())));
            assertTrue(history.commit(new BackfillJournalBatchRequest(List.of(payment),true)).eligible());
            status.setRollbackOnly();
        });
        assertTrue(history.commit(both).eligible());
        assertTrue(history.commit(both).operations().stream().allMatch(row -> row.alreadyRecorded()));
        var payable="EMPLOYEE_REIMBURSEMENT_PAYABLE";
        assertMoney("-5000000",reports.getLedger(payable,october,october,null,projectId,null,null,null,1,20).accounts().getFirst().closingBalance());
        assertMoney("0",reports.getLedger(payable,november,november,null,projectId,null,null,null,1,20).accounts().getFirst().closingBalance());
        assertMoney("5000000",userCash());
        System.out.printf("A4-EXP request=%d verification journal=%d payment journal=%d%n",
                requestId,journal("EXPENSE_VERIFIED",requestId),journal("EXPENSE_PAID",requestId));
    }

    @Test @Order(1) void reviewA5MissingSourcesAndPendingAtCutoff() {
        var october=LocalDate.of(2023,10,31); var november=october.plusDays(2);
        login("ACCOUNTANT");
        var slipId = tx.execute(status -> {
            var period=PayrollPeriod.builder().periodCode("CLOSE-"+suffix).name("Close review").month(10).year(2023).build();
            em.persist(period);
            var slip=Payslip.builder().payslipCode("REV-"+suffix).period(period).user(em.find(User.class,actors.get("EMPLOYEE").getId()))
                    .baseSalary(money("8000000")).finalNetSalary(money("8000000")).build();
            slip.setStatus(PayslipStatus.PAID); slip.setPaymentDate(october.atTime(12,0));
            em.persist(slip);
            return slip.getId();
        });
        var ref="CUTOFF-"+suffix;
        long line=bankEvidence.importLine("IFMS-TEST",ref,october,"IN",money("42"),"PENDING","October",actorId(),null);
        bankEvidence.importLine("IFMS-TEST",ref,november,"IN",money("42"),"BOOKED","November",actorId(),null);
        var preview = periods.previewClose("2023-10",1,100);
        assertFalse(preview.eligible());
        assertTrue(preview.issues().stream().anyMatch(row -> row.code().equals("MISSING_JOURNAL")
                && row.eventType().equals("PAYROLL_SETTLEMENT") && row.sourceId().equals(slipId.toString())));
        assertThrows(BaseException.class,() -> periods.close("2023-10","Must resolve missing payroll source",true));
        assertTrue(preview.carryForwardNotes().stream().anyMatch(lineNote -> lineNote.startsWith("1 dòng sao kê")));
        assertFalse(periods.previewClose("2023-11").carryForwardNotes().stream().anyMatch(lineNote -> lineNote.matches("[0-9]+ dòng sao kê.*")));
        System.out.printf("A5-CLOSE missing payslip=%d code=REV-%s bank=%s line=%d pending=1/0%n",slipId,suffix,ref,line);
    }

    @Test void reviewA8PagesAndWorkbook() throws Exception {
        login("ACCOUNTANT");
        var date = LocalDate.of(2002,10,31);
        assertEquals(0,bankEvidence.linePage(date,date,1,200).getTotal());
        tx.executeWithoutResult(status -> em.createNativeQuery("""
                INSERT INTO bank_statement_lines(bank_account,bank_reference,booking_date,direction,amount,state,imported_by)
                SELECT 'IFMS-TEST',:prefix || n,:date,'IN',42,'BOOKED',:actor FROM generate_series(1,2000) n
                """).setParameter("prefix","REVIEW-"+suffix+"-").setParameter("date",date)
                .setParameter("actor",actorId()).executeUpdate());
        assertEquals(2000,bankEvidence.linePage(date,date,10,200).getTotal());
        var movement = wallets.transfer(WalletOwnerType.COMPANY_FUND,1L,WalletOwnerType.USER,
                actorId(),money("42"),TransactionType.PAYSLIP_PAYMENT,ReferenceType.PAYSLIP,null,"Isolated reconciliation fixture");
        long last=bankEvidence.importLine("IFMS-TEST","REVIEW-"+suffix+"-2001",date,"OUT",money("42"),"PENDING","fixture",actorId(),movement.getId());
        var refs = new HashSet<String>();
        for (int page=1;page<=11;page++) {
            var result=bankEvidence.linePage(date,date,page,200);
            assertEquals(2001,result.getTotal()); assertEquals(11,result.getTotalPages());
            result.getItems().forEach(line -> assertTrue(refs.add(line.bankReference())));
        }
        assertEquals(2001,refs.size());
        var expected = new HashSet<String>();
        for (int code=1;code<=2001;code++) expected.add("REVIEW-"+suffix+"-"+code);
        assertEquals(expected,refs);
        try (var workbook=new XSSFWorkbook(new ByteArrayInputStream(excel.export("bank-statements",null,
                Map.of("from",date.toString(),"to",date.toString()))))) {
            var data=workbook.getSheet("Data");
            for(int row=1;row<=2001;row++) assertTrue(refs.remove(data.getRow(row).getCell(1).getStringCellValue()));
            assertTrue(refs.isEmpty());
        }
        var row=new HashMap<String,Object>(Map.of("bankAccount","IFMS-TEST","bankReference","REVIEW-"+suffix+"-2001",
                "bookingDate",date.plusDays(1).toString(),"direction","OUT","amount",money("42"),"state","BOOKED"));
        row.put("transactionId","1");
        var invalid=excel.preview("bank-statements",null,excelFile("bank-statements",null,List.of(row)));
        assertEquals(1,invalid.errors().size());
        assertEquals(2,invalid.errors().getFirst().row());
        assertTrue(invalid.errors().toString().contains("transactionId"),invalid.errors().toString());
        row.remove("transactionId");
        assertEquals(List.of("BANK_LINE:"+last),importExcelRows("bank-statements",null,List.of(row)));
        var confirmed = bankEvidence.linePage(date.plusDays(1),date.plusDays(1),1,200).getItems().getFirst();
        assertEquals(last,confirmed.id());
        assertEquals("BOOKED",confirmed.state());
        assertEquals(movement.getId(),confirmed.transactionId());
        System.out.printf("A8-BANK date=%s prefix=REVIEW-%s last=%d lines=0/2000/2001%n",date,suffix,last);
    }

    @Test void round1R2RepairsOnlyTheMissingPostOpeningJournal() {
        long legacy = approved(RequestType.EXPENSE,"1000","80",null,true);
        long repair = approved(RequestType.EXPENSE,"1000","110",null,true);
        login("ACCOUNTANT");
        var day = LocalDate.of(2003,10,31);
        var legacyDay = day.minusMonths(1);
        var repairEvidence = documents(repair,"110");
        var legacyEvidence = documents(legacy,"80");
        var correct = new BackfillJournalBatchRequest.OperationRequest(AccountingJournalEvent.EXPENSE_VERIFIED,
                repair, day, day, "R2 receipt reconciliation", repairEvidence, List.of());
        var beforeOpening = new BackfillJournalBatchRequest.OperationRequest(AccountingJournalEvent.EXPENSE_VERIFIED,
                legacy, legacyDay, legacyDay, "R2 pre-opening receipt", legacyEvidence, List.of());
        tx.executeWithoutResult(transaction -> {
            var openingDay = day.withDayOfMonth(1);
            var openingEntry = AccountingJournal.builder().journalCode("JRN-R2-OPEN-"+suffix)
                    .eventType(AccountingJournalEvent.OPENING_BALANCE).sourceType("OPENING_SCOPE").sourceId("PROJECT:"+projectId)
                    .businessDate(openingDay).postingDate(openingDay).postingPeriod("2003-10").totalAmount(money("1"))
                    .description("Isolated opening fixture").sourceSnapshot("{}")
                    .createdAt(openingDay.atStartOfDay(ZoneId.of("Asia/Ho_Chi_Minh")).toInstant()).build();
            openingEntry.getLines().add(AccountingJournalLine.builder().journal(openingEntry).lineNumber(1)
                    .accountCode("PROJECT_WALLET").accountName("Ví dự án").debitAmount(money("1"))
                    .creditAmount(BigDecimal.ZERO).effectDescription("R2 opening debit").build());
            openingEntry.getLines().add(AccountingJournalLine.builder().journal(openingEntry).lineNumber(2)
                    .accountCode("OPENING_BALANCE_CLEARING").accountName("Đối ứng mở sổ").debitAmount(BigDecimal.ZERO)
                    .creditAmount(money("1")).effectDescription("R2 opening credit").build());
            em.persist(openingEntry);

            for (var id : List.of(legacy,repair)) {
                var request=em.find(Request.class,id);
                request.setStatus(RequestStatus.ACCOUNTANT_VERIFIED);
                em.createNativeQuery("""
                        INSERT INTO request_histories(request_id,actor_id,action,status_after_action,created_at)
                        VALUES (:id,:actor,'VERIFY','ACCOUNTANT_VERIFIED',:date)
                        """).setParameter("id",id).setParameter("actor",actorId())
                        .setParameter("date",(id==repair ? day : legacyDay).atTime(10,0)).executeUpdate();
            }
            em.find(Project.class,projectId).setTotalSpent(money("190"));
            em.flush();
            var projectCash = wallets.getWallet(WalletOwnerType.PROJECT,projectId).getBalance();
            var userCashBefore = userCash();
            var pending = periods.previewClose("2003-10");
            assertFalse(pending.eligible());
            var issue = pending.issues().stream().filter(row -> "MISSING_JOURNAL".equals(row.code())).findFirst().orElseThrow();
            assertEquals(repair+"",issue.sourceId());
            assertEquals(em.find(Request.class,repair).getRequestCode(),issue.sourceCode());
            assertEquals(day,issue.businessDate());
            assertTrue(periods.previewClose("2003-09").eligible());
            assertTrue(history.preview(new BackfillJournalBatchRequest(List.of(beforeOpening),true))
                    .errors().getFirst().contains("trước mốc mở sổ"));
            var repairBatch=new BackfillJournalBatchRequest(List.of(correct),true);
            assertTrue(history.preview(repairBatch).eligible(), () -> history.preview(repairBatch).errors().toString());
            em.createNativeQuery("INSERT INTO accounting_periods(period,closed) VALUES ('2003-10',true)").executeUpdate();
            assertTrue(history.commit(repairBatch).errors().getFirst().contains("đã khóa"));
            em.createNativeQuery("DELETE FROM accounting_periods WHERE period='2003-10'").executeUpdate();
            var result=history.commit(repairBatch);
            assertTrue(result.eligible(),result.errors().toString());
            var journalId=journal("EXPENSE_VERIFIED",repair);
            assertTrue(periods.previewClose("2003-10").eligible(), () -> periods.previewClose("2003-10").issues().toString());
            periods.close("2003-10","R2 completed with validated receipt",true);
            assertTrue(history.commit(repairBatch).operations().getFirst().alreadyRecorded());
            assertEquals(journalId,journal("EXPENSE_VERIFIED",repair));
            assertEquals(projectCash,wallets.getWallet(WalletOwnerType.PROJECT,projectId).getBalance());
            assertEquals(userCashBefore,userCash());
            assertMoney("190",em.find(Project.class,projectId).getTotalSpent());
            System.out.printf("R2 opening=%s source=%s journal=%s period=2003-10%n",
                    openingEntry.getJournalCode(), issue.sourceCode(), em.find(AccountingJournal.class,journalId).getJournalCode());
            transaction.setRollbackOnly();
        });
    }

    @Test void round1R3BankWorkbookRejectsDuplicateAndStaleMatches() throws Exception {
        login("ACCOUNTANT");
        var day=LocalDate.of(2004,6,30);
        var matches=new ArrayList<Long>();
        for (int i=0;i<4;i++) {
            matches.add(wallets.transfer(WalletOwnerType.COMPANY_FUND,1L,WalletOwnerType.USER,
                    actorId(),money("42"),TransactionType.PAYSLIP_PAYMENT,ReferenceType.PAYSLIP,null,"R3 test").getId());
        }
        var first=round1StatementRow("R3-"+suffix+"-1",day,matches.get(0));
        var duplicate=round1StatementRow("R3-"+suffix+"-2",day,matches.get(0));
        var invalid=excel.preview("bank-statements",null,excelFile("bank-statements",null,List.of(first,duplicate)));
        assertEquals(1,invalid.errors().size());
        assertEquals(3,invalid.errors().getFirst().row());
        assertTrue(invalid.errors().getFirst().message().contains("dòng 2"));
        assertEquals(0,bankEvidence.linePage(day,day,1,20).getTotal());
        var second=round1StatementRow("R3-"+suffix+"-2",day,matches.get(1));
        assertEquals(2,importExcelRows("bank-statements",null,List.of(first,second)).size());
        var third=round1StatementRow("R3-"+suffix+"-3",day,matches.get(2));
        var fourth=round1StatementRow("R3-"+suffix+"-4",day,matches.get(3));
        var stale=excel.preview("bank-statements",null,excelFile("bank-statements",null,List.of(third,fourth)));
        assertTrue(stale.errors().isEmpty(),stale.errors().toString());
        bankEvidence.importLine("IFMS-TEST","R3-"+suffix+"-external",day,"OUT",money("42"),"BOOKED",
                "Independent match after preview",actorId(),matches.get(3));
        var rejected=excel.commit(stale.batchId());
        assertEquals(1,rejected.errors().size());
        assertEquals(3,rejected.errors().getFirst().row());
        var rows=bankEvidence.linePage(day,day,1,20).getItems();
        assertEquals(Set.of("r3-"+suffix+"-1","r3-"+suffix+"-2","r3-"+suffix+"-external"),
                new HashSet<>(rows.stream().map(row -> row.bankReference().toLowerCase(Locale.ROOT)).toList()));
        assertEquals(List.of(matches.get(0),matches.get(1),matches.get(3)),rows.stream().map(row -> row.transactionId()).toList());
        System.out.printf("R3 prefix=R3-%s transactions=%s duplicateRow=3 staleRow=3%n",suffix,matches);
    }

    private Map<String,Object> round1StatementRow(String code, LocalDate date, Long txId) {
        return Map.of("bankAccount","IFMS-TEST","bankReference",code,"bookingDate",date.toString(),
                "direction","OUT","amount",money("42"),"state","BOOKED","transactionId",txId);
    }

    @Test void round1R4StatementIsTraceableAtBothCutoffsAndInEachWorkbook() throws Exception {
        login("ACCOUNTANT");
        var october=LocalDate.of(2005,10,31);
        var november=october.plusDays(2);
        var ref="ST-1-"+suffix;
        long id=bankEvidence.importLine("IFMS-TEST",ref,october,"OUT",money("153"),"PENDING","Original ST-1",actorId(),null);
        assertEquals(id,bankEvidence.importLine("IFMS-TEST",ref,november,"OUT",money("153"),"BOOKED",
                "Confirmed ST-1 in November",actorId(),null));
        assertEquals(1,periods.previewClose("2005-10").pendingStatementCount());
        assertEquals(0,periods.previewClose("2005-11").pendingStatementCount());
        var original=BankStatementQueryRequest.DateBasis.ORIGINAL;
        var cutoff=bankEvidence.linePage(new BankStatementQueryRequest(october,october,original,october,true),1,20).getItems().getFirst();
        assertEquals(id,cutoff.id());
        assertEquals("PENDING",cutoff.state());
        assertEquals("Original ST-1",cutoff.description());
        assertEquals(october,cutoff.filterDate());
        assertTrue(bankEvidence.linePage(october,october,1,20).getItems().isEmpty());
        var confirmed=bankEvidence.linePage(november,november,1,20).getItems().getFirst();
        assertEquals(id,confirmed.id());
        assertEquals("BOOKED",confirmed.state());
        assertEquals("PENDING",confirmed.originalState());
        assertEquals(october,confirmed.originalBookingDate());
        assertEquals(november,confirmed.confirmationBookingDate());
        assertEquals(november,confirmed.filterDate());
        assertTrue(confirmed.confirmationEvidence().contains("Confirmed ST-1 in November"));
        assertEquals(1,bankEvidence.linePage(new BankStatementQueryRequest(october,november,original,null,false),1,20).getTotal());
        for (var day : List.of(october,november)) {
            var filters=new HashMap<>(Map.of("from",day.toString(),"to",day.toString()));
            if (day.equals(october)) filters.putAll(Map.of("dateBasis","ORIGINAL","asOf",day.toString(),"pendingOnly","true"));
            try (var workbook=new XSSFWorkbook(new ByteArrayInputStream(excel.export("bank-statements",null,filters)))) {
                var sheet=workbook.getSheet("Data");
                assertEquals(1,workbookDataRows(sheet));
                var line=sheet.getRow(1);
                assertEquals(ref,line.getCell(1).getStringCellValue());
                assertEquals(day.toString(),line.getCell(2).getStringCellValue());
                assertEquals(153.0,line.getCell(4).getNumericCellValue());
                assertEquals(day.equals(october)?"PENDING":"BOOKED",line.getCell(5).getStringCellValue());
                assertEquals(october.toString(),line.getCell(9).getStringCellValue());
                if (day.equals(november)) assertEquals(november.toString(),line.getCell(10).getStringCellValue());
            }
        }
        System.out.printf("R4 bank=%s line=%d October pending=1 November pending=0 amount=153%n",ref,id);
    }


    @Test void reviewA6AutoOffsetAndEffectivePayslipTotals() throws Exception {
        departmentFunding("6000000"); projectFunding("6000000","6005000");
        var request = approved(RequestType.ADVANCE,"6000000",null,false);
        login("ACCOUNTANT"); requests.disburse(request,actorId(),new DisburseRequest(PIN,"Payroll fixture advance",List.of()));
        companyCash("15000000");
        var employee=actors.get("EMPLOYEE");
        var ids=tx.execute(status -> {
            var period=PayrollPeriod.builder().periodCode("A6-"+suffix).name("Payroll offset review").month(11).year(2098).build();
            em.persist(period);
            var slip=Payslip.builder().payslipCode("A6-"+suffix).period(period).user(em.find(User.class,employee.getId()))
                    .baseSalary(money("10000000")).build();
            em.persist(slip);
            return List.of(period.getId(),slip.getId());
        });
        login("ACCOUNTANT");
        assertThrows(BaseException.class,() -> payroll.updatePayslipEntry(ids.get(0),ids.get(1),
                new UpdatePayslipEntryRequest(null,null,null,null,money("1"))));
        var entry=payroll.updatePayslipEntry(ids.get(0),ids.get(1),new UpdatePayslipEntryRequest(null,null,null,null,null));
        assertMoney("5000000",entry.advanceDeduct()); assertMoney("5000000",entry.finalNetSalary());
        payroll.autoNetting(ids.getFirst()); payroll.runPayroll(ids.getFirst());
        assertMoney("1000000",debt(advance(request)));
        var stalePeriod=tx.execute(status -> {
            var draft=PayrollPeriod.builder().periodCode("A6-STALE-"+suffix).name("Stale payroll review").month(12).year(2098).build();
            em.persist(draft);
            for (var user : List.of(employee,actors.get("SECOND"))) {
                var row=Payslip.builder().payslipCode("STALE-"+user.getId()+"-"+suffix).period(draft)
                        .user(em.find(User.class,user.getId())).baseSalary(money("2000000")).build();
                em.persist(row);
            }
            return draft.getId();
        });
        payroll.autoNetting(stalePeriod);
        login("EMPLOYEE");
        requests.returnAdvanceBalance(advance(request),actorId(),
                new AdvanceReturnRequest(money("100000"),"Change debt after netting","STALE-"+suffix));
        login("ACCOUNTANT");
        assertThrows(BaseException.class,() -> payroll.runPayroll(stalePeriod));
        payroll.autoNetting(stalePeriod);
        payroll.runPayroll(stalePeriod);
        assertMoney("0",debt(advance(request)));
        System.out.printf("A6-STALE period=%d changed debt=1000000/900000; rerun payroll succeeded%n",stalePeriod);
        tx.executeWithoutResult(status -> {
            var group=PayrollPeriod.builder().periodCode("A6-EFF-"+suffix).name("Effective payroll review").month(10).year(2024).build();
            em.persist(group);
            var user=em.find(User.class,employee.getId());
            var reversed=Payslip.builder().payslipCode("A6-OLD-"+suffix).period(group).user(user)
                    .baseSalary(money("8000000")).finalNetSalary(money("8000000")).status(PayslipStatus.REVERSED).build();
            em.persist(reversed);
            em.persist(Payslip.builder().payslipCode("A6-NEW-"+suffix).period(group).user(user)
                    .baseSalary(money("7000000")).finalNetSalary(money("7000000")).status(PayslipStatus.PAID)
                    .replacesPayslipId(reversed.getId()).build());
        });
        login("EMPLOYEE");
        var rows=slips.getMyPayslips(actorId(),2024,null,1,1);
        assertEquals(2,rows.getTotal()); assertEquals(2,rows.getTotalPages());
        assertMoney("7000000",slips.myMonthlyTotals(actorId()).stream().filter(month->month.year()==2024).findFirst().orElseThrow().effectiveNet());
        try(var book=new XSSFWorkbook(new ByteArrayInputStream(excel.export("my-payslips",null,Map.of())))) {
            var data=book.getSheet("Data");
            var amounts=new HashMap<String,Double>();
            for (var row : data) {
                String code=row.getCell(0).toString();
                if (code.startsWith("A6-OLD-") || code.startsWith("A6-NEW-"))
                    amounts.put(code,row.getCell(9).getNumericCellValue());
            }
            assertEquals(Map.of("A6-OLD-"+suffix,0.0,"A6-NEW-"+suffix,7_000_000.0),amounts);
        }
        System.out.printf("A6-PAY payslip=%d code=A6-%s offset=5000000 net=5000000; effective month code suffix=%s amount=7000000%n",
                ids.get(1),suffix,suffix);
    }

    @Test void reviewA7DateFiltersAndRecognizedDepartmentCosts() {
        departmentFunding("20000000"); projectFunding("20000000","20005000");
        Long dept=actors.get("EMPLOYEE").getDepartment().getId();
        var day=LocalDate.now(ZoneId.of("Asia/Ho_Chi_Minh"));
        var priorMonth=day.withDayOfMonth(1).minusDays(1);
        assertMoney("0",reports.departmentExpenses(day,day).getOrDefault(dept,BigDecimal.ZERO));
        var expense=approved(RequestType.EXPENSE,"3000000",null,true);
        login("ACCOUNTANT");
        try(var posting=AccountingPostingContext.open(priorMonth,priorMonth,"Fixture verified last month")) {
            requests.disburse(expense,actorId(),new DisburseRequest(PIN,"Approved expense",documents(expense,"3000000")));
        }
        assertMoney("3000000",reports.departmentExpenses(priorMonth,priorMonth).get(dept));
        requests.payExpense(expense,actorId(),new DisburseRequest(PIN,"Paid expense",List.of()));
        assertMoney("3000000",reports.departmentExpenses(priorMonth,priorMonth).get(dept));
        assertMoney("0",reports.departmentExpenses(day,day).getOrDefault(dept,BigDecimal.ZERO));

        for (var role : List.of("EMPLOYEE","TEAM_LEADER","MANAGER")) {
            login(role);
            var type = switch (role) { case "MANAGER" -> RequestType.DEPARTMENT_TOPUP;
                case "TEAM_LEADER" -> RequestType.PROJECT_TOPUP; default -> RequestType.ADVANCE; };
            long first=create(type,"1000",null,false).getId();
            long second=create(type,"1000",null,false).getId();
            long outside=create(type,"1000",null,false).getId();
            tx.executeWithoutResult(status -> {
                for (long id : List.of(first,second,outside)) {
                    LocalDateTime created= id==first ? day.minusDays(1).atStartOfDay()
                            : id==second ? day.atTime(23,59,59) : day.plusDays(1).atStartOfDay();
                    em.createNativeQuery("UPDATE requests SET created_at=:date WHERE id=:id")
                            .setParameter("date",created).setParameter("id",id).executeUpdate();
                }
            });
            var one = requests.getMyRequests(actorId(),type,RequestStatus.PENDING,"Integration evidence "+suffix,day.minusDays(1),day,1,1);
            var two = requests.getMyRequests(actorId(),type,RequestStatus.PENDING,"Integration evidence "+suffix,day.minusDays(1),day,2,1);
            assertEquals(2,one.getTotal()); assertEquals(second,one.getItems().getFirst().getId());
            assertEquals(first,two.getItems().getFirst().getId());
        }
        login("ACCOUNTANT");
        var reversed = corrections.reverse(journal("EXPENSE_PAID",expense),
                new ReverseAccountingJournalRequest("Reverse this month while preserving original expense period",PIN,day,null));
        assertMoney("3000000",reports.departmentExpenses(priorMonth,priorMonth).get(dept));
        assertMoney("-3000000",reports.departmentExpenses(day,day).get(dept));
        System.out.printf("A7-COST department=%d expense=%d verification=%d reversal=%s cost=0/3000000/3000000/-3000000%n",
                dept,expense,journal("EXPENSE_VERIFIED",expense),reversed.getLast().journalCode());
        prepareRound1PayrollAndPendingWithdrawal();
    }

    @Test void round1R6PersonalSummaryCountsVerifiedAndReversedSeparately() {
        int expectedPending=2;
        for (var role : List.of("EMPLOYEE","TEAM_LEADER","MANAGER")) {
            login(role);
            long userId=actorId();
            int pending=expectedPending++;
            tx.executeWithoutResult(status -> em.createNativeQuery("""
                    INSERT INTO requests(request_code,requester_id,project_id,type,amount,approved_amount,status,created_at,updated_at)
                    SELECT :prefix || n,:userId,:projectId,'EXPENSE',100,100,
                        CASE WHEN n<=:pending THEN 'PENDING' WHEN n=:pending+1 THEN 'ACCOUNTANT_VERIFIED' ELSE 'REVERSED' END,
                        CAST('2007-10-04' AS date)+make_interval(days=>n),now()
                    FROM generate_series(1,:pending+2) n
                    """).setParameter("prefix","R6-"+role+"-"+suffix+"-").setParameter("userId",userId)
                    .setParameter("projectId",projectId).setParameter("pending",pending).executeUpdate());
            var summary=new com.fasterxml.jackson.databind.ObjectMapper().valueToTree(requests.getMyRequestSummary(userId,role));
            int alreadyPaid="EMPLOYEE".equals(role) ? 0 : 1;
            assertEquals(pending+2+alreadyPaid,summary.get("totalRequests").asInt());
            assertEquals(pending,summary.get("pendingApproval").asInt());
            assertEquals(1,summary.get("totalVerified").asInt());
            assertEquals(1,summary.get("totalReversed").asInt());
            var day=LocalDate.of(2007,10,4);
            var page=requests.getMyRequests(userId,RequestType.EXPENSE,RequestStatus.PENDING,
                    null,day,day.plusDays(pending),2,1);
            assertEquals(pending,page.getTotal());
            assertEquals("R6-"+role+"-"+suffix+"-"+(pending-1),page.getItems().getFirst().getRequestCode());
            System.out.printf("R6 role=%s total=%d pending=%d verified=1 reversed=1%n",role,pending+2+alreadyPaid,pending);
        }
    }

    private void prepareRound1PayrollAndPendingWithdrawal() {
        var advance=approved(RequestType.ADVANCE,"6000000",null,false);
        login("ACCOUNTANT");
        requests.disburse(advance,actorId(),new DisburseRequest(PIN,"R5 payroll advance",List.of()));
        companyCash("10000000");
        long employee=actors.get("EMPLOYEE").getId();
        long accountant=actors.get("ACCOUNTANT").getId();
        wallets.lockFunds(WalletOwnerType.USER,employee,money("100000"));
        var before=wallets.getWallet(WalletOwnerType.USER,employee);
        var ids=tx.execute(status -> {
            var payrollPeriod=PayrollPeriod.builder().periodCode("R5-"+suffix).name("R5 salary notification")
                    .month(11).year(2097).build();
            em.persist(payrollPeriod);
            var payslip=Payslip.builder().payslipCode("R5-"+suffix).period(payrollPeriod).user(em.find(User.class,employee))
                    .baseSalary(money("10000000")).build();
            em.persist(payslip);
            var withdrawal=WithdrawRequest.builder().withdrawCode("WD-R5-"+suffix).userId(employee).amount(money("100000"))
                    .creditAccount("FIXTURE").creditAccountName("Fixture").creditBankCode("TEST").creditBankName("Fixture")
                    .status(WithdrawStatus.PENDING).build();
            em.persist(withdrawal);
            events.publishEvent(new WithdrawalPendingRecorded(withdrawal.getId()));
            return List.of(payrollPeriod.getId(),payslip.getId(),withdrawal.getId());
        });
        long withdrawal=ids.getLast();
        tx.executeWithoutResult(status -> events.publishEvent(new WithdrawalPendingRecorded(withdrawal)));
        tx.executeWithoutResult(status -> {
            var receives=em.createNativeQuery("""
                    SELECT user_id,COUNT(*) FROM notifications
                    WHERE type='WITHDRAWAL_PENDING' AND ref_id=:id AND user_id IN (:employee,:accountant)
                    GROUP BY user_id
                    """).setParameter("id",withdrawal).setParameter("employee",employee)
                    .setParameter("accountant",accountant).getResultList();
            assertEquals(1,receives.size());
            Object[] row=(Object[])receives.getFirst();
            assertEquals(accountant,((Number)row[0]).longValue());
            assertEquals(1,((Number)row[1]).longValue());
        });
        login("EMPLOYEE");
        assertThrows(org.springframework.security.access.AccessDeniedException.class,() -> withdrawalNotices.detail(withdrawal));
        login("ACCOUNTANT");
        assertEquals("WD-R5-"+suffix,withdrawalNotices.detail(withdrawal).code());
        assertEquals(WithdrawStatus.PENDING,withdrawalNotices.detail(withdrawal).status());
        var after=wallets.getWallet(WalletOwnerType.USER,employee);
        assertEquals(before.getBalance(),after.getBalance());
        assertEquals(before.getLockedBalance(),after.getLockedBalance());
        System.out.printf("R5 withdrawal=WD-R5-%s id=%d locked=100000 recipients=1 per Accountant; payroll=%d payslip=%d advance=%d%n",
                suffix,withdrawal,ids.getFirst(),ids.get(1),advance);
    }

    @Test void round1R7ParallelProjectAllocationCommitsBothWhenFunded() throws Exception {
        round1ProjectApprovals("100000000",2);
    }

    @Test void round1R7ParallelProjectAllocationHonorsPlanLimit() throws Exception {
        round1ProjectApprovals("40000000",1);
    }

    private void round1ProjectApprovals(String planned, int expectedSuccesses) throws Exception {
        departmentFunding("100000000");
        long dept=actors.get("MANAGER").getDepartment().getId();
        tx.executeWithoutResult(status -> em.find(Project.class,projectId).setTotalBudget(money(planned)));
        login("TEAM_LEADER");
        var first=create(RequestType.PROJECT_TOPUP,"20000000",null,false);
        var second=create(RequestType.PROJECT_TOPUP,"30000000",null,false);
        var ready=new CountDownLatch(2);
        var gate=new CountDownLatch(1);
        var sourceRows=List.of(first,second);
        var succeeded=new ArrayList<RequestDetailResponse>();
        try (var executor=Executors.newFixedThreadPool(2)) {
            var approvals=sourceRows.stream().map(request -> executor.submit(() -> {
                login("MANAGER");
                try {
                    ready.countDown();
                    assertTrue(gate.await(10,TimeUnit.SECONDS));
                    requests.approveManagerRequest(request.getId(),actorId(),new ApproveRequestRequest("Parallel project approval",null));
                    return true;
                } catch (BaseException failure) {
                    assertTrue(failure.getMessage().contains("vượt ngân sách"),failure.getMessage());
                    return false;
                } finally {
                    SecurityContextHolder.clearContext();
                }
            })).toList();
            try { assertTrue(ready.await(10,TimeUnit.SECONDS)); }
            finally { gate.countDown(); }
            for (int i=0;i<approvals.size();i++) {
                if (approvals.get(i).get(20,TimeUnit.SECONDS)) succeeded.add(sourceRows.get(i));
            }
        }
        assertEquals(expectedSuccesses,succeeded.size());
        var allocated=succeeded.stream().map(RequestDetailResponse::getAmount).reduce(BigDecimal.ZERO,BigDecimal::add);
        if (expectedSuccesses==2) assertMoney("50000000",allocated);
        assertMoney(money("5000").add(allocated).toPlainString(),wallets.getWallet(WalletOwnerType.PROJECT,projectId).getBalance());
        assertMoney(money("100000000").subtract(allocated).toPlainString(),wallets.getWallet(WalletOwnerType.DEPARTMENT,dept).getBalance());
        login("MANAGER");
        assertMoney(money("100000000").subtract(allocated).toPlainString(),departments.getBudgetSnapshot(dept)[1]);
        var evidence=tx.execute(status -> {
            assertMoney(money("5000").add(allocated).toPlainString(),em.find(Project.class,projectId).getAvailableBudget());
            List<String> codes=new ArrayList<>();
            for (var source : sourceRows) {
                var entries=em.createQuery("select j from AccountingJournal j where j.eventType='PROJECT_ALLOCATION' and j.requestId=:id",AccountingJournal.class)
                        .setParameter("id",source.getId()).getResultList();
                boolean posted=succeeded.contains(source);
                assertEquals(posted ? 1 : 0,entries.size());
                assertEquals(posted ? RequestStatus.PAID : RequestStatus.PENDING,em.find(Request.class,source.getId()).getStatus());
                if (posted) {
                    assertEquals(0,source.getAmount().compareTo(entries.getFirst().getTotalAmount()));
                    codes.add(source.getRequestCode()+"/"+entries.getFirst().getJournalCode());
                }
            }
            return codes;
        });
        System.out.printf("R7 concurrent project=%d planned=%s approved=%s journals=%s total=%s%n",projectId,planned,
                succeeded.stream().map(RequestDetailResponse::getRequestCode).toList(),evidence,allocated);
    }

    @Test void round1R7HistoricalAdvanceRetainsOctoberBalanceAndNoCashReturn() {
        departmentFunding("5000000");
        projectFunding("5000000","5005000");
        var request=approved(RequestType.ADVANCE,"5000000",null,false);
        var october=LocalDate.of(2006,10,31);
        var november=october.plusDays(2);
        login("ACCOUNTANT");
        try (var posting=AccountingPostingContext.open(october,october,"R7 October advance")) {
            requests.disburse(request,actorId(),new DisburseRequest(PIN,"R7 October advance",List.of()));
        }
        var advanceId=advance(request);
        long original=journal("ADVANCE_DISBURSED",request);
        var reversal=corrections.reverse(original,new ReverseAccountingJournalRequest("R7 reverse in November",PIN,november,null)).getFirst();
        var amounts=List.of(october,november).stream().map(day -> reports.getLedger(
                "ADVANCE_RECEIVABLE",day,day,null,projectId,null,null,null,1,20).accounts().getFirst().closingBalance()).toList();
        assertMoney("5000000",amounts.getFirst());
        assertMoney("0",amounts.getLast());
        tx.executeWithoutResult(status -> {
            var balance=em.find(AdvanceBalance.class,advanceId);
            assertMoney("0",balance.getCashReturnedAmount());
            assertMoney("5000000",balance.getDisbursementReversedAmount());
        });
        assertMoney("0",userCash());
        System.out.printf("R7 historical request=%d original=%d reversal=%s final cashReturned=0 balances=%s%n",
                request,original,reversal.journalCode(),amounts);
    }

    @Test void round1R8RoleWorkbooksMatchIndependentDepartmentFixture() throws Exception {
        departmentFunding("20000000");
        projectFunding("10000000","10005000");
        var expense=approved(RequestType.EXPENSE,"3000000",null,true);
        login("ACCOUNTANT");
        requests.disburse(expense,actorId(),new DisburseRequest(PIN,"R8 expense evidence",documents(expense,"3000000")));
        var advance=approved(RequestType.ADVANCE,"2000000",null,false);
        login("ACCOUNTANT");
        requests.disburse(advance,actorId(),new DisburseRequest(PIN,"R8 advance evidence",List.of()));
        var dept=actors.get("MANAGER").getDepartment();
        var scope=Map.of("departmentId",dept.getId().toString());
        for (var role : List.of("MANAGER","CFO","ACCOUNTANT")) {
            login(role);
            try (var budgets=new XSSFWorkbook(new ByteArrayInputStream(excel.export("department-budgets",null,scope)));
                 var members=new XSSFWorkbook(new ByteArrayInputStream(excel.export("department-employees",null,scope)))) {
                var budgetsSheet=budgets.getSheet("Data");
                assertEquals(1,workbookDataRows(budgetsSheet));
                var row=budgetsSheet.getRow(1);
                assertEquals(dept.getCode(),row.getCell(0).getStringCellValue());
                assertEquals(20_015_000.0,row.getCell(2).getNumericCellValue());
                assertEquals(10_000_000.0,row.getCell(3).getNumericCellValue());
                assertEquals(8_005_000.0,row.getCell(5).getNumericCellValue());
                assertEquals(3_000_000.0,row.getCell(6).getNumericCellValue());
                assertEquals(2_000_000.0,row.getCell(7).getNumericCellValue());
                var membersSheet=members.getSheet("Data");
                assertEquals(6,workbookDataRows(membersSheet));
                var debts=new HashMap<String,Double>();
                for (int i=1;i<=6;i++) {
                    var member=membersSheet.getRow(i);
                    assertEquals(dept.getName(),member.getCell(3).getStringCellValue());
                    assertNull(debts.put(member.getCell(0).getStringCellValue(),member.getCell(5).getNumericCellValue()));
                }
                assertEquals(Map.of("AD"+suffix,0.0,"CF"+suffix,0.0,"AC"+suffix,0.0,"MA"+suffix,0.0,
                        "TE"+suffix,0.0,"EM"+suffix,2_000_000.0),debts);
            }
        }
        for (var role : List.of("MANAGER","TEAM_LEADER","CFO","ACCOUNTANT")) {
            login(role);
            try (var costs=new XSSFWorkbook(new ByteArrayInputStream(excel.export("project-cost-details",null,scope)))) {
                var sheet=costs.getSheet("Data");
                assertEquals(1,workbookDataRows(sheet));
                var row=sheet.getRow(1);
                assertEquals("IT"+suffix+" · Integration "+suffix,row.getCell(0).getStringCellValue());
                assertEquals("IP"+suffix+" · Active phase",row.getCell(1).getStringCellValue());
                assertEquals(10_005_000.0,row.getCell(3).getNumericCellValue());
                assertEquals(3_000_000.0,row.getCell(4).getNumericCellValue());
                assertEquals(3_000_000.0,row.getCell(5).getNumericCellValue());
                assertEquals(0.0,row.getCell(6).getNumericCellValue());
            }
        }
        var advanceCode=tx.execute(status -> em.find(Request.class,advance).getRequestCode());
        for (var role : List.of("ADMIN","CFO","ACCOUNTANT","MANAGER","TEAM_LEADER","EMPLOYEE")) {
            login(role);
            try (var book=new XSSFWorkbook(new ByteArrayInputStream(excel.export("advance-balances",null,scope)))) {
                var sheet=book.getSheet("Data");
                assertEquals(1,workbookDataRows(sheet));
                var row=sheet.getRow(1);
                assertEquals(advanceCode,row.getCell(0).getStringCellValue());
                assertEquals(dept.getName(),row.getCell(2).getStringCellValue());
                assertEquals(2_000_000.0,row.getCell(4).getNumericCellValue());
                assertEquals(0.0,row.getCell(6).getNumericCellValue());
                assertEquals(2_000_000.0,row.getCell(10).getNumericCellValue());
            }
        }
        login("ACCOUNTANT");
        var journalCode=tx.execute(status -> em.find(AccountingJournal.class,journal("EXPENSE_VERIFIED",expense)).getJournalCode());
        try (var entries=new XSSFWorkbook(new ByteArrayInputStream(excel.export("journals",null,
                    Map.of("requestId",expense.toString(),"departmentId",dept.getId().toString()))));
             var balances=new XSSFWorkbook(new ByteArrayInputStream(excel.export("account-balances",null,
                    Map.of("projectId",projectId.toString(),"account","PROJECT_EXPENSE"))))) {
            var journalSheet=entries.getSheet("Data");
            assertEquals(2,workbookDataRows(journalSheet));
            var debit=journalSheet.getRow(1);
            var credit=journalSheet.getRow(2);
            for (var row : List.of(debit,credit)) {
                assertEquals(journalCode,row.getCell(0).getStringCellValue());
                assertEquals("EXPENSE_VERIFIED",row.getCell(2).getStringCellValue());
                assertEquals("REQUEST:"+expense,row.getCell(3).getStringCellValue());
            }
            assertEquals("PROJECT_EXPENSE",debit.getCell(8).getStringCellValue());
            assertEquals(3_000_000.0,debit.getCell(10).getNumericCellValue());
            assertEquals("EMPLOYEE_REIMBURSEMENT_PAYABLE",credit.getCell(8).getStringCellValue());
            assertEquals(3_000_000.0,credit.getCell(11).getNumericCellValue());
            var accountSheet=balances.getSheet("Data");
            assertEquals(1,workbookDataRows(accountSheet));
            var account=accountSheet.getRow(1);
            assertEquals("PROJECT_EXPENSE",account.getCell(0).getStringCellValue());
            assertEquals(0.0,account.getCell(2).getNumericCellValue());
            assertEquals(3_000_000.0,account.getCell(3).getNumericCellValue());
            assertEquals(0.0,account.getCell(4).getNumericCellValue());
            assertEquals(3_000_000.0,account.getCell(5).getNumericCellValue());
        }
        login("MANAGER");
        try (var excluded=new XSSFWorkbook(new ByteArrayInputStream(excel.export("department-employees",null,
                Map.of("departmentId",otherDepartmentId.toString()))))) {
            assertEquals(0,workbookDataRows(excluded.getSheet("Data")));
        }
        System.out.printf("R8 department=%s project=IT%s rows=1/6/1/1/2/1 expense=%d journal=%s advance=%s excludedDepartment=%d%n",
                dept.getCode(),suffix,expense,journalCode,advanceCode,otherDepartmentId);
    }

    @Test void leaderOldestPendingSortsBeforePagination() {
        login("EMPLOYEE");
        long older = create(RequestType.ADVANCE, "1000", null, false).getId();
        long newest = create(RequestType.ADVANCE, "1000", null, false).getId();
        long sameTime = create(RequestType.ADVANCE, "1000", null, false).getId();
        long approved = create(RequestType.ADVANCE, "1000", null, false).getId();
        LocalDateTime oldTime = LocalDateTime.now().minusDays(3).withNano(0);
        tx.executeWithoutResult(status -> {
            for (long id : List.of(older, newest, sameTime, approved)) {
                LocalDateTime createdAt = id == newest ? oldTime.plusDays(1)
                        : id == approved ? oldTime.minusDays(1) : oldTime;
                em.createNativeQuery("UPDATE requests SET created_at = :createdAt WHERE id = :id")
                        .setParameter("createdAt", createdAt).setParameter("id", id).executeUpdate();
            }
            em.find(Request.class, approved).setStatus(RequestStatus.APPROVED_BY_TEAM_LEADER);
        });

        login("TEAM_LEADER");
        String search = "Integration evidence " + suffix;
        List<Long> expected = List.of(older, sameTime, newest);
        for (int page = 0; page < expected.size(); page++) {
            var result = requests.getTlApprovals(
                    actorId(), RequestType.ADVANCE, RequestStatus.PENDING, projectId, search, true, page, 1);
            assertEquals(3, result.getTotal());
            assertEquals(expected.get(page), result.getItems().getFirst().getId());
        }
        var defaultSort = requests.getTlApprovals(
                actorId(), RequestType.ADVANCE, RequestStatus.PENDING, projectId, search, false, 0, 1);
        assertEquals(newest, defaultSort.getItems().getFirst().getId());
        var history = requests.getTlApprovals(
                actorId(), RequestType.ADVANCE, RequestStatus.APPROVED_BY_TEAM_LEADER, projectId, search, true, 0, 1);
        assertEquals(1, history.getTotal());
        assertEquals(approved, history.getItems().getFirst().getId());
    }

    @Test void managerAttentionUsesExactScopedSpendBeforePagination() {
        String search = "Attention " + suffix;
        login("MANAGER");
        long managerId = actorId();
        tx.executeWithoutResult(status -> {
            status.setRollbackOnly();
            Project exact = em.find(Project.class, projectId);
            exact.setName(search + " category-threshold");
            exact.setTotalSpent(money("1000"));
            em.find(PhaseCategoryBudget.class, new PhaseCategoryBudgetId(phaseId, categoryId))
                    .setCurrentSpent(money("1750"));
            var additionalPhase = ProjectPhase.builder().phaseCode("RISKPH" + suffix).name("Second phase")
                    .project(exact).status(PhaseStatus.CLOSED).budgetLimit(money("3000")).build();
            em.persist(additionalPhase);
            em.persist(PhaseCategoryBudget.builder()
                    .id(new PhaseCategoryBudgetId(additionalPhase.getId(), categoryId)).phase(additionalPhase)
                    .category(em.find(ExpenseCategory.class, categoryId))
                    .budgetLimit(money("3000")).currentSpent(money("2500")).build());

            var user = em.find(User.class, managerId);
            var foreign = em.find(Department.class, otherDepartmentId);
            Long aboveThresholdId = null;
            for (String kind : List.of("above", "below", "zero", "paused", "foreign")) {
                BigDecimal budget = kind.equals("zero") ? BigDecimal.ZERO : money("1000");
                BigDecimal spent = kind.equals("below") ? money("849.99") : money("950");
                Project project = Project.builder().name(search + " " + kind).projectCode(kind + suffix)
                        .department(kind.equals("foreign") ? foreign : exact.getDepartment()).manager(user)
                        .totalBudget(budget).totalSpent(spent)
                        .status(kind.equals("paused") ? ProjectStatus.PAUSED : ProjectStatus.ACTIVE).build();
                em.persist(project);
                wallets.createWallet(WalletOwnerType.PROJECT, project.getId());
                if (kind.equals("above")) aboveThresholdId = project.getId();
            }

            var first = managerProjects.getDepartmentProjects(managerId, ProjectStatus.ACTIVE, search, true, 1, 1);
            var second = managerProjects.getDepartmentProjects(managerId, ProjectStatus.ACTIVE, search, true, 2, 1);
            assertEquals(2, first.getTotal());
            assertEquals(2, first.getTotalPages());
            assertEquals(aboveThresholdId, first.getItems().getFirst().id());
            assertEquals(2, second.getTotal());
            var exactThreshold = second.getItems().getFirst();
            assertEquals(projectId, exactThreshold.id());
            assertMoney("4250", exactThreshold.totalSpent());
            assertMoney("5000", exactThreshold.totalBudget());
            assertEquals(1, managerProjects.getDepartmentProjects(
                    managerId, ProjectStatus.ACTIVE, search + " category-threshold", true, 1, 1).getTotal());
            assertEquals(1, managerProjects.getDepartmentProjects(
                    managerId, ProjectStatus.PAUSED, search, true, 1, 1).getTotal());
            assertEquals(4, managerProjects.getDepartmentProjects(
                    managerId, ProjectStatus.ACTIVE, search, false, 1, 1).getTotal());
        });
    }

    private long workbookDataRows(org.apache.poi.ss.usermodel.Sheet sheet) {
        return java.util.stream.StreamSupport.stream(sheet.spliterator(),false)
                .filter(row -> row.getRowNum()>0 && row.getCell(0)!=null && !"TỔNG".equals(row.getCell(0).toString()))
                .count();
    }


    @Test void reviewA4PayrollEvidenceAndAdvance501() {
        login("ACCOUNTANT");
        var employee=actors.get("EMPLOYEE").getId(); var other=actors.get("SECOND").getId();
        tx.executeWithoutResult(status -> {
            em.createNativeQuery("""
                    WITH source AS (
                      INSERT INTO requests(request_code,requester_id,project_id,type,amount,approved_amount,status,created_at,updated_at)
                      SELECT :prefix || n,:user,:project,'ADVANCE',100,100,'PAID',now(),now()
                      FROM generate_series(1,501) n RETURNING id
                    )
                    INSERT INTO advance_balances(user_id,advance_request_id,original_amount,remaining_amount,
                        legacy_unclassified_amount,status,settled_at,created_at)
                      SELECT :user,id,100,0,100,'SETTLED',now(),now() FROM source
                    """).setParameter("prefix","A4-"+suffix+"-").setParameter("user",employee)
                    .setParameter("project",projectId).executeUpdate();
        });
        var lookup = history.employeeAdvances(employee,null,11,50);
        assertEquals(501,lookup.getTotal()); assertEquals(1,lookup.getItems().size());
        var code=lookup.getItems().getFirst().code();
        assertEquals("A4-"+suffix+"-501",code);
        assertEquals(lookup.getItems().getFirst().id(),history.employeeAdvances(employee,code,1,50).getItems().getFirst().id());
        assertEquals(0,history.employeeAdvances(other,code,1,50).getTotal());

        var firstRequest=approved(RequestType.ADVANCE,"1000","500",null,false);
        var secondRequest=approved(RequestType.ADVANCE,"1000","500",null,false);
        login("ACCOUNTANT");
        for(var req:List.of(firstRequest,secondRequest))
            requests.disburse(req,actorId(),new DisburseRequest(PIN,"Historical disbursement",List.of()));
        var first=advance(firstRequest); var second=advance(secondRequest);
        var slip=tx.execute(status -> {
            em.createNativeQuery("""
                    UPDATE advance_balances SET legacy_unclassified_amount=500,remaining_amount=0,status='SETTLED',settled_at=now()
                    WHERE id IN (:first,:second)
                    """).setParameter("first",first).setParameter("second",second).executeUpdate();
            var period=PayrollPeriod.builder().periodCode("HIST-"+suffix).name("Historical payroll").year(1999).month(1).build();
            em.persist(period);
            var row=Payslip.builder().payslipCode("HIST-"+suffix).period(period).user(em.find(User.class,employee))
                    .baseSalary(money("1000")).advanceDeduct(money("1000")).finalNetSalary(BigDecimal.ZERO)
                    .status(PayslipStatus.PAID).build();
            em.persist(row);
            return row.getId();
        });
        var now=LocalDate.now(ZoneId.of("Asia/Ho_Chi_Minh"));
        var allocationList=List.of(new BackfillJournalBatchRequest.PayrollAllocationRequest(first,money("500"),"Evidence item A"),
                new BackfillJournalBatchRequest.PayrollAllocationRequest(second,money("500"),"Evidence item B"));
        var offset=new BackfillJournalBatchRequest.OperationRequest(AccountingJournalEvent.PAYROLL_SETTLEMENT,slip,now,now,
                "Verified historical payroll",List.of(),allocationList);
        var batch=new BackfillJournalBatchRequest(List.of(offset),true);
        assertTrue(history.preview(batch).eligible(),() -> history.preview(batch).errors().toString());
        assertTrue(history.commit(batch).eligible());
        assertTrue(history.commit(batch).operations().getFirst().alreadyRecorded());
        tx.executeWithoutResult(status -> {
            var journal=em.createQuery("select j from AccountingJournal j where j.eventType='PAYROLL_SETTLEMENT' and j.sourceId=:id",AccountingJournal.class)
                    .setParameter("id",slip.toString()).getSingleResult();
            assertTrue(journal.getSourceSnapshot().contains("Evidence item A"));
            assertTrue(journal.getSourceSnapshot().contains("Evidence item B"));
            assertTrue(journal.getSourceSnapshot().contains("requestCode"));
            assertMoney("500",em.find(AdvanceBalance.class,first).getPayrollOffsetAmount());
            assertMoney("500",em.find(AdvanceBalance.class,second).getPayrollOffsetAmount());
            System.out.printf("A4-OFFSET payslip=%d journal=%s advance=%d/%d lookup=%s%n",slip,journal.getJournalCode(),first,second,code);
        });
    }

}
