package com.mdmesh.tienda.rest.json;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;

/** The scanned signed sale document as a data URL (PDF, or an image the console scrolled into a PDF). */
@JsonIgnoreProperties(ignoreUnknown = true)
public class SaleDocumentRequest {

    private String document;
    private String fileName;

    public String getDocument() {
        return document;
    }

    public void setDocument(String document) {
        this.document = document;
    }

    public String getFileName() {
        return fileName;
    }

    public void setFileName(String fileName) {
        this.fileName = fileName;
    }
}
