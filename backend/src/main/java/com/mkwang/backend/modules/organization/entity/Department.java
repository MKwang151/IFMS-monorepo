package com.mkwang.backend.modules.organization.entity;

import com.mkwang.backend.common.base.BaseEntity;
import com.mkwang.backend.modules.user.entity.User;
import jakarta.persistence.*;
import lombok.*;

import java.math.BigDecimal;

/**
 * Department entity - Represents company departments.
 * Each department has a manager and budget allocation.
 */
@Entity
@org.hibernate.annotations.DynamicUpdate
@Table(name = "departments", indexes = {
    @Index(name = "idx_departments_code", columnList = "code")
})
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class Department extends BaseEntity {

  @Id
  @GeneratedValue(strategy = GenerationType.IDENTITY)
  private Long id;

  @Column(nullable = false)
  private String name;

  @Column(unique = true, nullable = false, length = 20)
  private String code;

  @ManyToOne(fetch = FetchType.LAZY)
  @JoinColumn(name = "manager_id")
  private User manager;

  // Hạn mức đã ghi nhận lũy kế, gồm số khởi tạo từ dữ liệu cũ.
  @Column(name = "total_project_quota", precision = 19, scale = 2, columnDefinition = "DECIMAL(19,2) DEFAULT 0")
  @Builder.Default
  private BigDecimal totalProjectQuota = BigDecimal.ZERO;

  // Số dư khả dụng sau các giao dịch cấp vốn và đảo cấp vốn.
  @Column(name = "total_available_balance", precision = 19, scale = 2, columnDefinition = "DECIMAL(19,2) DEFAULT 0")
  @Builder.Default
  private BigDecimal totalAvailableBalance = BigDecimal.ZERO;

}
