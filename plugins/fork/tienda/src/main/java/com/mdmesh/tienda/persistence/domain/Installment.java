package com.mdmesh.tienda.persistence.domain;

import java.io.Serializable;
import java.math.BigDecimal;

/** One scheduled payment of a sale: the down payment (0) or an installment (1..N). */
public class Installment implements Serializable {

    private static final long serialVersionUID = 1L;

    /** 0 is the down payment; 1..N are the financed installments. */
    private int number;
    private long dueAt;
    private BigDecimal amount = BigDecimal.ZERO;
    private BigDecimal paid = BigDecimal.ZERO;
    private BigDecimal balance = BigDecimal.ZERO;
    /** paid, partial, pending or overdue. */
    private String status = "pending";

    public int getNumber() {
        return number;
    }

    public void setNumber(int number) {
        this.number = number;
    }

    public long getDueAt() {
        return dueAt;
    }

    public void setDueAt(long dueAt) {
        this.dueAt = dueAt;
    }

    public BigDecimal getAmount() {
        return amount;
    }

    public void setAmount(BigDecimal amount) {
        this.amount = amount;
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

    public String getStatus() {
        return status;
    }

    public void setStatus(String status) {
        this.status = status;
    }
}
