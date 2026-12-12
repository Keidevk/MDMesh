package com.mdmesh.tienda.rest.json;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;

import java.math.BigDecimal;

/** One payment posted from the client history. */
@JsonIgnoreProperties(ignoreUnknown = true)
public class PaymentRequest {

    private BigDecimal amount;
    private Integer installmentNumber;
    /** When the buyer paid; missing means now. */
    private Long paidAt;
    /** Bank/transfer/cash receipt number; required. */
    private String reference;

    public BigDecimal getAmount() {
        return amount;
    }

    public void setAmount(BigDecimal amount) {
        this.amount = amount;
    }

    public Integer getInstallmentNumber() {
        return installmentNumber;
    }

    public void setInstallmentNumber(Integer installmentNumber) {
        this.installmentNumber = installmentNumber;
    }

    public Long getPaidAt() {
        return paidAt;
    }

    public void setPaidAt(Long paidAt) {
        this.paidAt = paidAt;
    }

    public String getReference() {
        return reference;
    }

    public void setReference(String reference) {
        this.reference = reference;
    }
}
