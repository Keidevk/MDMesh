package com.mdmesh.tienda.rest.json;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.mdmesh.tienda.persistence.domain.PhotoSlot;

import java.util.List;

/** Optional photo slots of a phone capture session; without slots the session takes the three client photos. */
@JsonIgnoreProperties(ignoreUnknown = true)
public class CreatePhotoSessionRequest {

    private List<PhotoSlot> slots;

    public List<PhotoSlot> getSlots() {
        return slots;
    }

    public void setSlots(List<PhotoSlot> slots) {
        this.slots = slots;
    }
}
