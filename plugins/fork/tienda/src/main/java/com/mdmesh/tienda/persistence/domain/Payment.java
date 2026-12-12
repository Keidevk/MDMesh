package com.mdmesh.tienda.persistence.domain;

import java.io.Serializable;
import java.math.BigDecimal;

/** One payment made against a sale. Payments are recorded as they happen; the balance is derived from them. */
public class Payment implements Serializable {

    private static final long serialVersionUID = 1L;

    private Integer id;
    private int customerId;
    private int storeId;
    private Integer saleId;
    /** 0 is the down payment; 1..N are the financed installments. */
    private int installmentNumber;
    private BigDecimal amount = BigDecimal.ZERO;
    /** The bank/transfer/cash receipt the shop attached to the payment. */
    private String reference;
    private long paidAt;

    public Integer getId() {
        return id;
    }

    public void setId(Integer id) {
        this.id = id;
    }

    public int getCustomerId() {
        return customerId;
    }

    public void setCustomerId(int customerId) {
        this.customerId = customerId;
    }

    public int getStoreId() {
        return storeId;
    }

    public void setStoreId(int storeId) {
        this.storeId = storeId;
    }

    public Integer getSaleId() {
        return saleId;
    }

    public void setSaleId(Integer saleId) {
        this.saleId = saleId;
    }

    public int getInstallmentNumber() {
        return installmentNumber;
    }

    public void setInstallmentNumber(int installmentNumber) {
        this.installmentNumber = installmentNumber;
    }

    public BigDecimal getAmount() {
        return amount;
    }

    public void setAmount(BigDecimal amount) {
        this.amount = amount;
    }

    public String getReference() {
        return reference;
    }

    public void setReference(String reference) {
        this.reference = reference;
    }

    public long getPaidAt() {
        return paidAt;
    }

    public void setPaidAt(long paidAt) {
        this.paidAt = paidAt;
    }
}
