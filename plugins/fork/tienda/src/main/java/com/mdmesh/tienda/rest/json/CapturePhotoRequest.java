package com.mdmesh.tienda.rest.json;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;

/**
 * What the phone's capture page sends for one photo: the image as a data URL, exactly as the console's own forms send
 * it.
 */
@JsonIgnoreProperties(ignoreUnknown = true)
public class CapturePhotoRequest {

    private String photo;

    public String getPhoto() {
        return photo;
    }

    public void setPhoto(String photo) {
        this.photo = photo;
    }
}
