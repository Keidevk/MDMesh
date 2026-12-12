package com.mdmesh.tienda.rest.json;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;

import java.util.ArrayList;
import java.util.List;

/** The users that administer one shop. Only a super-admin changes this list. */
@JsonIgnoreProperties(ignoreUnknown = true)
public class StoreAdminsRequest {

    private List<Integer> userIds = new ArrayList<>();

    public List<Integer> getUserIds() {
        return userIds;
    }

    public void setUserIds(List<Integer> userIds) {
        this.userIds = userIds == null ? new ArrayList<>() : userIds;
    }
}
