package com.mdmesh.tienda.rest.json;

import com.mdmesh.tienda.persistence.domain.Client;
import com.mdmesh.tienda.persistence.domain.SaleReference;

import java.math.BigDecimal;
import java.util.List;

/**
 * A request to sell a product. The sale price is optional: when it is missing, the product's current sale price is
 * used. The buyer is either an existing client ({@link #clientId}) or a new one ({@link #client}) registered in the
 * same transaction. {@link #installments} overrides the product's default installment plan.
 */
public class SaleRequest {

    private Integer productId;
    /** The specific unit (IMEI) sold, when the product is tracked by unit. */
    private Integer unitId;
    private int quantity = 1;
    private BigDecimal unitSalePrice;
    /** True for a cash sale (paid in full at once, no installments). */
    private boolean cash;
    /** The three personal references required for every sale. */
    private List<SaleReference> references;
    private Integer installments;
    /** weekly, biweekly or monthly; missing uses the product's plan. */
    private String frequency;
    /** Sale date in epoch millis. Missing means now. */
    private Long soldAt;
    /** How much the buyer paid at the start; the rest is split into the installments. */
    private BigDecimal initialPayment;
    /** Whether that down payment was received with the sale. */
    private Boolean initialPaid;
    private String initialPaymentReference;
    private Long initialPaidAt;
    private Integer clientId;
    private Client client;

    public Integer getProductId() {
        return productId;
    }

    public void setProductId(Integer productId) {
        this.productId = productId;
    }

    public Integer getUnitId() {
        return unitId;
    }

    public void setUnitId(Integer unitId) {
        this.unitId = unitId;
    }

    public boolean isCash() {
        return cash;
    }

    public void setCash(boolean cash) {
        this.cash = cash;
    }

    public List<SaleReference> getReferences() {
        return references;
    }

    public void setReferences(List<SaleReference> references) {
        this.references = references;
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

    public Integer getInstallments() {
        return installments;
    }

    public void setInstallments(Integer installments) {
        this.installments = installments;
    }

    public String getFrequency() {
        return frequency;
    }

    public void setFrequency(String frequency) {
        this.frequency = frequency;
    }

    public Long getSoldAt() {
        return soldAt;
    }

    public void setSoldAt(Long soldAt) {
        this.soldAt = soldAt;
    }

    public BigDecimal getInitialPayment() {
        return initialPayment;
    }

    public void setInitialPayment(BigDecimal initialPayment) {
        this.initialPayment = initialPayment;
    }

    public Boolean getInitialPaid() {
        return initialPaid;
    }

    public void setInitialPaid(Boolean initialPaid) {
        this.initialPaid = initialPaid;
    }

    public String getInitialPaymentReference() {
        return initialPaymentReference;
    }

    public void setInitialPaymentReference(String initialPaymentReference) {
        this.initialPaymentReference = initialPaymentReference;
    }

    public Long getInitialPaidAt() {
        return initialPaidAt;
    }

    public void setInitialPaidAt(Long initialPaidAt) {
        this.initialPaidAt = initialPaidAt;
    }

    public Integer getClientId() {
        return clientId;
    }

    public void setClientId(Integer clientId) {
        this.clientId = clientId;
    }

    public Client getClient() {
        return client;
    }

    public void setClient(Client client) {
        this.client = client;
    }
}
