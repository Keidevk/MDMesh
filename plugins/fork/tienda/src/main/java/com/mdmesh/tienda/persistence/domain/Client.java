package com.mdmesh.tienda.persistence.domain;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;
import com.hmdm.persistence.domain.CustomerData;

import java.io.Serializable;

/**
 * A client of a shop. The photos are write-only on the wire: they are uploaded as data URLs and served by their own
 * endpoint, so a client list never carries the image bytes. {@link #hasPhoto}, {@link #hasDocumentPhoto} and
 * {@link #hasDocumentBackPhoto} tell the console which images exist. The identity document has a front and a back
 * photo.
 */
@JsonIgnoreProperties(ignoreUnknown = true, value = {"customerId", "storeId", "common"})
public class Client implements CustomerData, Serializable {

    private static final long serialVersionUID = 1L;

    private Integer id;
    private int customerId;
    private int storeId;
    private String fullName;
    private String documentNumber;
    private String address;
    private long createdAt;
    private long updatedAt;
    private boolean hasPhoto;
    private boolean hasDocumentPhoto;
    private boolean hasDocumentBackPhoto;

    @JsonProperty(access = JsonProperty.Access.WRITE_ONLY)
    private String photo;

    @JsonProperty(access = JsonProperty.Access.WRITE_ONLY)
    private String documentPhoto;

    @JsonProperty(access = JsonProperty.Access.WRITE_ONLY)
    private String documentBackPhoto;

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

    public String getFullName() {
        return fullName;
    }

    public void setFullName(String fullName) {
        this.fullName = fullName;
    }

    public String getDocumentNumber() {
        return documentNumber;
    }

    public void setDocumentNumber(String documentNumber) {
        this.documentNumber = documentNumber;
    }

    public String getAddress() {
        return address;
    }

    public void setAddress(String address) {
        this.address = address;
    }

    public long getCreatedAt() {
        return createdAt;
    }

    public void setCreatedAt(long createdAt) {
        this.createdAt = createdAt;
    }

    public long getUpdatedAt() {
        return updatedAt;
    }

    public void setUpdatedAt(long updatedAt) {
        this.updatedAt = updatedAt;
    }

    public boolean isHasPhoto() {
        return hasPhoto;
    }

    public void setHasPhoto(boolean hasPhoto) {
        this.hasPhoto = hasPhoto;
    }

    public boolean isHasDocumentPhoto() {
        return hasDocumentPhoto;
    }

    public void setHasDocumentPhoto(boolean hasDocumentPhoto) {
        this.hasDocumentPhoto = hasDocumentPhoto;
    }

    public boolean isHasDocumentBackPhoto() {
        return hasDocumentBackPhoto;
    }

    public void setHasDocumentBackPhoto(boolean hasDocumentBackPhoto) {
        this.hasDocumentBackPhoto = hasDocumentBackPhoto;
    }

    public String getPhoto() {
        return photo;
    }

    public void setPhoto(String photo) {
        this.photo = photo;
    }

    public String getDocumentPhoto() {
        return documentPhoto;
    }

    public void setDocumentPhoto(String documentPhoto) {
        this.documentPhoto = documentPhoto;
    }

    public String getDocumentBackPhoto() {
        return documentBackPhoto;
    }

    public void setDocumentBackPhoto(String documentBackPhoto) {
        this.documentBackPhoto = documentBackPhoto;
    }
}
