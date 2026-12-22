package com.mdmesh.tienda.persistence.domain;

import com.fasterxml.jackson.annotation.JsonIgnore;
import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;

import java.io.Serializable;

/**
 * One physical phone of a product: its own IMEI, the photo of the IMEI label, and whether it is still available or
 * was sold. Selling one unit leaves the other units of the same model available.
 */
@JsonIgnoreProperties(ignoreUnknown = true, value = {"customerId", "storeId", "common"})
public class ProductUnit implements Serializable {

    private static final long serialVersionUID = 1L;

    public static final String STATUS_AVAILABLE = "available";
    public static final String STATUS_SOLD = "sold";

    private Integer id;
    private int customerId;
    private int storeId;
    private Integer productId;
    private String imei = "";
    /** available or sold. */
    private String status = STATUS_AVAILABLE;
    private Integer saleId;
    private long createdAt;
    private Long soldAt;
    private boolean hasImeiPhoto;

    /** Data URL of the IMEI photo, sent when the unit is registered. Never returned by the API. */
    @JsonProperty(access = JsonProperty.Access.WRITE_ONLY)
    private String imeiPhoto;

    @JsonIgnore
    private String imeiPhotoContentType;
    @JsonIgnore
    private String imeiPhotoData;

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

    public Integer getProductId() {
        return productId;
    }

    public void setProductId(Integer productId) {
        this.productId = productId;
    }

    public String getImei() {
        return imei;
    }

    public void setImei(String imei) {
        this.imei = imei;
    }

    public String getStatus() {
        return status;
    }

    public void setStatus(String status) {
        this.status = status;
    }

    public Integer getSaleId() {
        return saleId;
    }

    public void setSaleId(Integer saleId) {
        this.saleId = saleId;
    }

    public long getCreatedAt() {
        return createdAt;
    }

    public void setCreatedAt(long createdAt) {
        this.createdAt = createdAt;
    }

    public Long getSoldAt() {
        return soldAt;
    }

    public void setSoldAt(Long soldAt) {
        this.soldAt = soldAt;
    }

    public boolean isHasImeiPhoto() {
        return hasImeiPhoto;
    }

    public void setHasImeiPhoto(boolean hasImeiPhoto) {
        this.hasImeiPhoto = hasImeiPhoto;
    }

    public String getImeiPhoto() {
        return imeiPhoto;
    }

    public void setImeiPhoto(String imeiPhoto) {
        this.imeiPhoto = imeiPhoto;
    }

    public String getImeiPhotoContentType() {
        return imeiPhotoContentType;
    }

    public void setImeiPhotoContentType(String imeiPhotoContentType) {
        this.imeiPhotoContentType = imeiPhotoContentType;
    }

    public String getImeiPhotoData() {
        return imeiPhotoData;
    }

    public void setImeiPhotoData(String imeiPhotoData) {
        this.imeiPhotoData = imeiPhotoData;
    }
}
