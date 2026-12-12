package com.mdmesh.tienda.persistence.domain;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.hmdm.persistence.domain.CustomerData;

import java.io.Serializable;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;

/**
 * A completed sale. The prices are copied at sale time so later price changes do not rewrite history. The schedule
 * and payments are filled by the client history queries, not by the plain sales list.
 */
@JsonIgnoreProperties(ignoreUnknown = true, value = {"customerId", "storeId", "common"})
public class Sale implements CustomerData, Serializable {

    private static final long serialVersionUID = 1L;

    private Integer id;
    private int customerId;
    private int storeId;
    private Integer productId;
    private String productName;
    private int quantity;
    private BigDecimal unitSalePrice = BigDecimal.ZERO;
    private BigDecimal unitPurchasePrice = BigDecimal.ZERO;
    private BigDecimal total = BigDecimal.ZERO;
    private BigDecimal profit = BigDecimal.ZERO;
    private Integer clientId;
    private String clientName;
    private String documentNumber;
    private int installments = 1;
    private String frequency = "monthly";
    private BigDecimal installmentAmount = BigDecimal.ZERO;
    private BigDecimal initialPayment = BigDecimal.ZERO;
    private long soldAt;

    /** Filled by the client history queries: payments received and what is still owed on this sale. */
    private BigDecimal paid = BigDecimal.ZERO;
    private BigDecimal balance = BigDecimal.ZERO;
    private List<Installment> schedule = new ArrayList<>();
    private List<Payment> payments = new ArrayList<>();

    @Override
    public int getCustomerId() {
        return customerId;
    }

    @Override
    public void setCustomerId(int customerId) {
        this.customerId = customerId;
    }

    public Integer getId() {
        return id;
    }

    public void setId(Integer id) {
        this.id = id;
    }

    public int getStoreId() {
        return storeId;
    }

    public void setStoreId(int storeId) {
        this.storeId = storeId;
    }

    public Integer getProductId() {
        return productId;
    }

    public void setProductId(Integer productId) {
        this.productId = productId;
    }

    public String getProductName() {
        return productName;
    }

    public void setProductName(String productName) {
        this.productName = productName;
    }

    public int getQuantity() {
        return quantity;
    }

    public void setQuantity(int quantity) {
        this.quantity = quantity;
    }

    public BigDecimal getUnitSalePrice() {
        return unitSalePrice;
    }

    public void setUnitSalePrice(BigDecimal unitSalePrice) {
        this.unitSalePrice = unitSalePrice;
    }

    public BigDecimal getUnitPurchasePrice() {
        return unitPurchasePrice;
    }

    public void setUnitPurchasePrice(BigDecimal unitPurchasePrice) {
        this.unitPurchasePrice = unitPurchasePrice;
    }

    public BigDecimal getTotal() {
        return total;
    }

    public void setTotal(BigDecimal total) {
        this.total = total;
    }

    public BigDecimal getProfit() {
        return profit;
    }

    public void setProfit(BigDecimal profit) {
        this.profit = profit;
    }

    public Integer getClientId() {
        return clientId;
    }

    public void setClientId(Integer clientId) {
        this.clientId = clientId;
    }

    public String getClientName() {
        return clientName;
    }

    public void setClientName(String clientName) {
        this.clientName = clientName;
    }

    public String getDocumentNumber() {
        return documentNumber;
    }

    public void setDocumentNumber(String documentNumber) {
        this.documentNumber = documentNumber;
    }

    public int getInstallments() {
        return installments;
    }

    public void setInstallments(int installments) {
        this.installments = installments;
    }

    public String getFrequency() {
        return frequency;
    }

    public void setFrequency(String frequency) {
        this.frequency = frequency;
    }

    public BigDecimal getInstallmentAmount() {
        return installmentAmount;
    }

    public void setInstallmentAmount(BigDecimal installmentAmount) {
        this.installmentAmount = installmentAmount;
    }

    public BigDecimal getInitialPayment() {
        return initialPayment;
    }

    public void setInitialPayment(BigDecimal initialPayment) {
        this.initialPayment = initialPayment;
    }

    public long getSoldAt() {
        return soldAt;
    }

    public void setSoldAt(long soldAt) {
        this.soldAt = soldAt;
    }

    public BigDecimal getPaid() {
        return paid;
    }

    public void setPaid(BigDecimal paid) {
        this.paid = paid;
    }

    public BigDecimal getBalance() {
        return balance;
    }

    public void setBalance(BigDecimal balance) {
        this.balance = balance;
    }

    public List<Installment> getSchedule() {
        return schedule;
    }

    public void setSchedule(List<Installment> schedule) {
        this.schedule = schedule;
    }

    public List<Payment> getPayments() {
        return payments;
    }

    public void setPayments(List<Payment> payments) {
        this.payments = payments;
    }
}
