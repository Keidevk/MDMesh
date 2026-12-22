package com.mdmesh.tienda.persistence.domain;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.hmdm.persistence.domain.CustomerData;

import java.io.Serializable;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;

/**
 * A phone in stock. Profit per unit is the sale price minus the purchase price (read-only, computed).
 */
@JsonIgnoreProperties(ignoreUnknown = true, value = {"customerId", "storeId", "common"})
public class Product implements CustomerData, Serializable {

    private static final long serialVersionUID = 1L;

    private Integer id;
    private int customerId;
    private int storeId;
    private String name;
    private String brand;
    private String storage;
    private String imei;
    private int quantity;
    private BigDecimal purchasePrice = BigDecimal.ZERO;
    private BigDecimal salePrice = BigDecimal.ZERO;
    /** Suggested down payment, separate from the financed installments. */
    private BigDecimal initialPayment = BigDecimal.ZERO;
    /** Whether the phone may be selected when registering a sale. */
    private boolean forSale = true;
    /** How many installments this phone is offered in when it is registered in the stock. */
    private int installments = 1;
    /** The installment frequency: weekly, biweekly or monthly. */
    private String frequency = "monthly";
    private long createdAt;
    /** Individual units (one per IMEI) when the product is tracked by unit. */
    private List<ProductUnit> units = new ArrayList<>();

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

    public String getName() {
        return name;
    }

    public void setName(String name) {
        this.name = name;
    }

    public String getBrand() {
        return brand;
    }

    public void setBrand(String brand) {
        this.brand = brand;
    }

    public String getStorage() {
        return storage;
    }

    public void setStorage(String storage) {
        this.storage = storage;
    }

    public String getImei() {
        return imei;
    }

    public void setImei(String imei) {
        this.imei = imei;
    }

    public int getQuantity() {
        return quantity;
    }

    public void setQuantity(int quantity) {
        this.quantity = quantity;
    }

    public BigDecimal getPurchasePrice() {
        return purchasePrice;
    }

    public void setPurchasePrice(BigDecimal purchasePrice) {
        this.purchasePrice = purchasePrice;
    }

    public BigDecimal getSalePrice() {
        return salePrice;
    }

    public void setSalePrice(BigDecimal salePrice) {
        this.salePrice = salePrice;
    }

    public BigDecimal getInitialPayment() {
        return initialPayment;
    }

    public void setInitialPayment(BigDecimal initialPayment) {
        this.initialPayment = initialPayment;
    }

    public boolean isForSale() {
        return forSale;
    }

    public void setForSale(boolean forSale) {
        this.forSale = forSale;
    }

    public List<ProductUnit> getUnits() {
        return units;
    }

    public void setUnits(List<ProductUnit> units) {
        this.units = units == null ? new ArrayList<ProductUnit>() : units;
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

    public long getCreatedAt() {
        return createdAt;
    }

    public void setCreatedAt(long createdAt) {
        this.createdAt = createdAt;
    }

    /**
     * Gets the profit per unit. Computed from the two prices, never read from or written to the database.
     */
    public BigDecimal getProfit() {
        BigDecimal cost = purchasePrice == null ? BigDecimal.ZERO : purchasePrice;
        BigDecimal price = salePrice == null ? BigDecimal.ZERO : salePrice;
        return price.subtract(cost);
    }
}
