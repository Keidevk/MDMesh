package com.mdmesh.tienda.persistence.domain;

import com.fasterxml.jackson.annotation.JsonIgnore;
import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;

import java.io.Serializable;
import java.util.List;
import java.util.Map;

/**
 * A short-lived hand-off between the console and a phone. The console creates it for one user, shows the phone a link
 * carrying {@link #token}, and the phone uploads the three photos there. The console polls the same session and copies
 * the photos into the client form. The photos are data URLs, as the console sends them, and the session expires so a
 * leaked link does not stay useful.
 */
@JsonIgnoreProperties(ignoreUnknown = true)
public class PhotoSession implements Serializable {

    private static final long serialVersionUID = 1L;

    private String token;

    /** Internal: the organization and the console user that created the session. Never sent to the phone or the API. */
    @JsonProperty(access = JsonProperty.Access.WRITE_ONLY)
    private int customerId;

    @JsonProperty(access = JsonProperty.Access.WRITE_ONLY)
    private int userId;

    private long createdAt;
    private long expiresAt;

    /** Data URL of the buyer's photo, or null until the phone uploads it. */
    private String clientPhoto;

    /** Data URL of the front side of the identity document. */
    private String documentPhoto;

    /** Data URL of the back side of the identity document. */
    private String documentBackPhoto;

    /** Dynamic slots (IMEI photos, reference cédula copies) when this session is not the fixed client session. */
    private List<PhotoSlot> slots;
    /** Photos uploaded for the dynamic slots, by slot key. */
    private Map<String, String> photos;

    @JsonIgnore
    private String slotsJson;
    @JsonIgnore
    private String photosJson;

    public String getToken() {
        return token;
    }

    public void setToken(String token) {
        this.token = token;
    }

    public int getCustomerId() {
        return customerId;
    }

    public void setCustomerId(int customerId) {
        this.customerId = customerId;
    }

    public int getUserId() {
        return userId;
    }

    public void setUserId(int userId) {
        this.userId = userId;
    }

    public long getCreatedAt() {
        return createdAt;
    }

    public void setCreatedAt(long createdAt) {
        this.createdAt = createdAt;
    }

    public long getExpiresAt() {
        return expiresAt;
    }

    public void setExpiresAt(long expiresAt) {
        this.expiresAt = expiresAt;
    }

    public String getClientPhoto() {
        return clientPhoto;
    }

    public void setClientPhoto(String clientPhoto) {
        this.clientPhoto = clientPhoto;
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

    public List<PhotoSlot> getSlots() {
        return slots;
    }

    public void setSlots(List<PhotoSlot> slots) {
        this.slots = slots;
    }

    public Map<String, String> getPhotos() {
        return photos;
    }

    public void setPhotos(Map<String, String> photos) {
        this.photos = photos;
    }

    public String getSlotsJson() {
        return slotsJson;
    }

    public void setSlotsJson(String slotsJson) {
        this.slotsJson = slotsJson;
    }

    public String getPhotosJson() {
        return photosJson;
    }

    public void setPhotosJson(String photosJson) {
        this.photosJson = photosJson;
    }
}
