package com.mdmesh.tienda.persistence.domain;

import java.io.Serializable;

/**
 * One stored client image. {@link #data} is standard base64, without the data URL prefix.
 */
public class ClientPhoto implements Serializable {

    private static final long serialVersionUID = 1L;

    private String contentType;
    private String data;

    public String getContentType() {
        return contentType;
    }

    public void setContentType(String contentType) {
        this.contentType = contentType;
    }

    public String getData() {
        return data;
    }

    public void setData(String data) {
        this.data = data;
    }
}
