package com.mdmesh.tienda.persistence.domain;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;

import java.io.Serializable;

/**
 * One photo slot of a phone capture session: the key the console uses to read the photo back, the title the phone
 * shows and its capture hints.
 */
@JsonIgnoreProperties(ignoreUnknown = true)
public class PhotoSlot implements Serializable {

    private static final long serialVersionUID = 1L;

    private String key;
    private String title;
    private String hint;
    /** "environment" (rear camera, default) or "user" (front camera). */
    private String facing;

    public PhotoSlot() {
    }

    public PhotoSlot(String key, String title, String hint, String facing) {
        this.key = key;
        this.title = title;
        this.hint = hint;
        this.facing = facing;
    }

    public String getKey() {
        return key;
    }

    public void setKey(String key) {
        this.key = key;
    }

    public String getTitle() {
        return title;
    }

    public void setTitle(String title) {
        this.title = title;
    }

    public String getHint() {
        return hint;
    }

    public void setHint(String hint) {
        this.hint = hint;
    }

    public String getFacing() {
        return facing;
    }

    public void setFacing(String facing) {
        this.facing = facing;
    }
}
