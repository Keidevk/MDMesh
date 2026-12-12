package com.mdmesh.tienda.rest;

import com.hmdm.rest.json.Response;
import com.hmdm.security.SecurityContext;
import com.mdmesh.tienda.persistence.TiendaDAO;
import com.mdmesh.tienda.persistence.domain.Client;
import com.mdmesh.tienda.persistence.domain.ClientPhoto;
import com.mdmesh.tienda.persistence.domain.PhotoSession;
import com.mdmesh.tienda.persistence.domain.Product;
import com.mdmesh.tienda.rest.json.CapturePhotoRequest;
import com.mdmesh.tienda.rest.json.PaymentRequest;
import com.mdmesh.tienda.rest.json.SaleRequest;
import com.mdmesh.tienda.rest.json.StoreAdminsRequest;
import com.mdmesh.tienda.rest.json.StoreRequest;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import javax.inject.Inject;
import javax.inject.Singleton;
import javax.ws.rs.Consumes;
import javax.ws.rs.DELETE;
import javax.ws.rs.DefaultValue;
import javax.ws.rs.GET;
import javax.ws.rs.POST;
import javax.ws.rs.PUT;
import javax.ws.rs.Path;
import javax.ws.rs.PathParam;
import javax.ws.rs.Produces;
import javax.ws.rs.QueryParam;
import javax.ws.rs.core.MediaType;
import java.io.IOException;
import java.io.InputStream;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Scanner;

/**
 * Console API for the Tienda plugin. Reads need plugin_tienda_view; writes need plugin_tienda_edit; shops are managed by
 * a super-admin. Every shop-scoped call takes an optional {@code store} query parameter: the shop the caller works in.
 */
@Singleton
@Path("/plugins/tienda")
public class TiendaResource {

    private static final Logger logger = LoggerFactory.getLogger(TiendaResource.class);

    private static final String PERMISSION_VIEW = "plugin_tienda_view";
    private static final String PERMISSION_EDIT = "plugin_tienda_edit";

    private final TiendaDAO dao;

    @Inject
    public TiendaResource(TiendaDAO dao) {
        this.dao = dao;
    }

    // ------------------------------------------------------------------ stores

    @GET
    @Path("/private/stores")
    @Produces(MediaType.APPLICATION_JSON)
    public Response listStores() {
        if (!allowed(PERMISSION_VIEW)) {
            return Response.PERMISSION_DENIED();
        }
        try {
            return Response.OK(dao.listStores());
        } catch (Exception e) {
            logger.error("Error listing stores", e);
            return Response.INTERNAL_ERROR();
        }
    }

    @POST
    @Path("/private/stores")
    @Consumes(MediaType.APPLICATION_JSON)
    @Produces(MediaType.APPLICATION_JSON)
    public Response addStore(StoreRequest request) {
        if (!dao.isStoreSuperAdmin()) {
            return Response.PERMISSION_DENIED();
        }
        try {
            return Response.OK(dao.addStore(request));
        } catch (IllegalArgumentException e) {
            return Response.ERROR(e.getMessage());
        } catch (Exception e) {
            logger.error("Error adding store", e);
            return Response.INTERNAL_ERROR();
        }
    }

    @PUT
    @Path("/private/stores")
    @Consumes(MediaType.APPLICATION_JSON)
    @Produces(MediaType.APPLICATION_JSON)
    public Response updateStore(StoreRequest request) {
        if (!dao.isStoreSuperAdmin()) {
            return Response.PERMISSION_DENIED();
        }
        try {
            dao.updateStore(request);
            return Response.OK();
        } catch (IllegalArgumentException e) {
            return Response.ERROR(e.getMessage());
        } catch (Exception e) {
            logger.error("Error updating store", e);
            return Response.INTERNAL_ERROR();
        }
    }

    @DELETE
    @Path("/private/stores/{id}")
    @Produces(MediaType.APPLICATION_JSON)
    public Response deleteStore(@PathParam("id") int id) {
        if (!dao.isStoreSuperAdmin()) {
            return Response.PERMISSION_DENIED();
        }
        try {
            dao.deleteStore(id);
            return Response.OK();
        } catch (IllegalArgumentException e) {
            return Response.ERROR(e.getMessage());
        } catch (Exception e) {
            logger.error("Error deleting store", e);
            return Response.INTERNAL_ERROR();
        }
    }

    @GET
    @Path("/private/stores/{id}/admins")
    @Produces(MediaType.APPLICATION_JSON)
    public Response listStoreAdmins(@PathParam("id") int id) {
        if (!dao.isStoreSuperAdmin()) {
            return Response.PERMISSION_DENIED();
        }
        try {
            return Response.OK(dao.listStoreAdmins(id));
        } catch (IllegalArgumentException e) {
            return Response.ERROR(e.getMessage());
        } catch (Exception e) {
            logger.error("Error listing store administrators", e);
            return Response.INTERNAL_ERROR();
        }
    }

    @PUT
    @Path("/private/stores/{id}/admins")
    @Consumes(MediaType.APPLICATION_JSON)
    @Produces(MediaType.APPLICATION_JSON)
    public Response updateStoreAdmins(@PathParam("id") int id, StoreAdminsRequest request) {
        if (!dao.isStoreSuperAdmin()) {
            return Response.PERMISSION_DENIED();
        }
        try {
            dao.updateStoreAdmins(id, request == null ? null : request.getUserIds());
            return Response.OK();
        } catch (IllegalArgumentException e) {
            return Response.ERROR(e.getMessage());
        } catch (Exception e) {
            logger.error("Error updating store administrators", e);
            return Response.INTERNAL_ERROR();
        }
    }

    // ---------------------------------------------------------------- products

    @GET
    @Path("/private/products")
    @Produces(MediaType.APPLICATION_JSON)
    public Response listProducts(@QueryParam("store") Integer storeId) {
        if (!allowed(PERMISSION_VIEW)) {
            return Response.PERMISSION_DENIED();
        }
        try {
            return Response.OK(dao.listProducts(storeId));
        } catch (IllegalArgumentException e) {
            return Response.ERROR(e.getMessage());
        } catch (Exception e) {
            logger.error("Error listing products", e);
            return Response.INTERNAL_ERROR();
        }
    }

    @POST
    @Path("/private/products")
    @Consumes(MediaType.APPLICATION_JSON)
    @Produces(MediaType.APPLICATION_JSON)
    public Response addProduct(Product product, @QueryParam("store") Integer storeId) {
        if (!allowed(PERMISSION_EDIT)) {
            return Response.PERMISSION_DENIED();
        }
        try {
            return Response.OK(dao.addProduct(product, storeId));
        } catch (IllegalArgumentException e) {
            return Response.ERROR(e.getMessage());
        } catch (Exception e) {
            logger.error("Error adding product", e);
            return Response.INTERNAL_ERROR();
        }
    }

    @PUT
    @Path("/private/products")
    @Consumes(MediaType.APPLICATION_JSON)
    @Produces(MediaType.APPLICATION_JSON)
    public Response updateProduct(Product product, @QueryParam("store") Integer storeId) {
        if (!allowed(PERMISSION_EDIT)) {
            return Response.PERMISSION_DENIED();
        }
        try {
            dao.updateProduct(product, storeId);
            return Response.OK();
        } catch (IllegalArgumentException e) {
            return Response.ERROR(e.getMessage());
        } catch (Exception e) {
            logger.error("Error updating product", e);
            return Response.INTERNAL_ERROR();
        }
    }

    @DELETE
    @Path("/private/products/{id}")
    @Produces(MediaType.APPLICATION_JSON)
    public Response deleteProduct(@PathParam("id") int id, @QueryParam("store") Integer storeId) {
        if (!allowed(PERMISSION_EDIT)) {
            return Response.PERMISSION_DENIED();
        }
        try {
            dao.deleteProduct(id, storeId);
            return Response.OK();
        } catch (IllegalArgumentException e) {
            return Response.ERROR(e.getMessage());
        } catch (Exception e) {
            logger.error("Error deleting product", e);
            return Response.INTERNAL_ERROR();
        }
    }

    // ----------------------------------------------------------------- clients

    @GET
    @Path("/private/clients")
    @Produces(MediaType.APPLICATION_JSON)
    public Response listClients(@QueryParam("store") Integer storeId) {
        if (!allowed(PERMISSION_VIEW)) {
            return Response.PERMISSION_DENIED();
        }
        try {
            return Response.OK(dao.listClients(storeId));
        } catch (IllegalArgumentException e) {
            return Response.ERROR(e.getMessage());
        } catch (Exception e) {
            logger.error("Error listing clients", e);
            return Response.INTERNAL_ERROR();
        }
    }

    @POST
    @Path("/private/clients")
    @Consumes(MediaType.APPLICATION_JSON)
    @Produces(MediaType.APPLICATION_JSON)
    public Response addClient(Client client, @QueryParam("store") Integer storeId) {
        if (!allowed(PERMISSION_EDIT)) {
            return Response.PERMISSION_DENIED();
        }
        try {
            return Response.OK(dao.addClient(client, storeId));
        } catch (IllegalArgumentException e) {
            return Response.ERROR(e.getMessage());
        } catch (Exception e) {
            logger.error("Error adding client", e);
            return Response.INTERNAL_ERROR();
        }
    }

    @PUT
    @Path("/private/clients")
    @Consumes(MediaType.APPLICATION_JSON)
    @Produces(MediaType.APPLICATION_JSON)
    public Response updateClient(Client client, @QueryParam("store") Integer storeId) {
        if (!allowed(PERMISSION_EDIT)) {
            return Response.PERMISSION_DENIED();
        }
        try {
            return Response.OK(dao.updateClient(client, storeId));
        } catch (IllegalArgumentException e) {
            return Response.ERROR(e.getMessage());
        } catch (Exception e) {
            logger.error("Error updating client", e);
            return Response.INTERNAL_ERROR();
        }
    }

    @DELETE
    @Path("/private/clients/{id}")
    @Produces(MediaType.APPLICATION_JSON)
    public Response deleteClient(@PathParam("id") int id, @QueryParam("store") Integer storeId) {
        if (!allowed(PERMISSION_EDIT)) {
            return Response.PERMISSION_DENIED();
        }
        try {
            dao.deleteClient(id, storeId);
            return Response.OK();
        } catch (IllegalArgumentException e) {
            return Response.ERROR(e.getMessage());
        } catch (Exception e) {
            logger.error("Error deleting client", e);
            return Response.INTERNAL_ERROR();
        }
    }

    @GET
    @Path("/private/clients/{id}/photo/{kind}")
    @Produces(MediaType.WILDCARD)
    public javax.ws.rs.core.Response clientPhoto(@PathParam("id") int id,
                                                 @PathParam("kind") String kind,
                                                 @QueryParam("store") Integer storeId) {
        if (!allowed(PERMISSION_VIEW)) {
            return javax.ws.rs.core.Response.status(javax.ws.rs.core.Response.Status.FORBIDDEN).build();
        }
        try {
            ClientPhoto photo = dao.getClientPhoto(id, kind, storeId);
            if (photo == null || photo.getData() == null) {
                return javax.ws.rs.core.Response.status(javax.ws.rs.core.Response.Status.NOT_FOUND).build();
            }
            byte[] bytes = Base64.getDecoder().decode(photo.getData());
            return javax.ws.rs.core.Response.ok(bytes)
                    .type(photo.getContentType())
                    .header("Cache-Control", "private, max-age=300")
                    .build();
        } catch (IllegalArgumentException e) {
            return javax.ws.rs.core.Response.status(javax.ws.rs.core.Response.Status.NOT_FOUND).build();
        } catch (Exception e) {
            logger.error("Error reading client photo", e);
            return javax.ws.rs.core.Response.serverError().build();
        }
    }

    @GET
    @Path("/private/clients/{id}/history")
    @Produces(MediaType.APPLICATION_JSON)
    public Response clientHistory(@PathParam("id") int id, @QueryParam("store") Integer storeId) {
        if (!allowed(PERMISSION_VIEW)) {
            return Response.PERMISSION_DENIED();
        }
        try {
            return Response.OK(dao.getClientHistory(id, storeId));
        } catch (IllegalArgumentException e) {
            return Response.ERROR(e.getMessage());
        } catch (Exception e) {
            logger.error("Error reading a client's history", e);
            return Response.INTERNAL_ERROR();
        }
    }

    // ------------------------------------------------------- mobile photo sessions

    @POST
    @Path("/private/photo-sessions")
    @Produces(MediaType.APPLICATION_JSON)
    public Response createPhotoSession() {
        if (!allowed(PERMISSION_EDIT)) {
            return Response.PERMISSION_DENIED();
        }
        try {
            return Response.OK(dao.createPhotoSession());
        } catch (Exception e) {
            logger.error("Error creating a photo session", e);
            return Response.INTERNAL_ERROR();
        }
    }

    @GET
    @Path("/private/photo-sessions/{token}")
    @Produces(MediaType.APPLICATION_JSON)
    public Response getPhotoSession(@PathParam("token") String token) {
        if (!allowed(PERMISSION_EDIT)) {
            return Response.PERMISSION_DENIED();
        }
        try {
            return Response.OK(dao.getPhotoSession(token));
        } catch (Exception e) {
            logger.error("Error reading a photo session", e);
            return Response.INTERNAL_ERROR();
        }
    }

    /** The page the phone opens: a small standalone form with the three camera buttons. */
    @GET
    @Path("/public/capture/{token}")
    @Produces(MediaType.TEXT_HTML)
    public javax.ws.rs.core.Response capturePage(@PathParam("token") String token) {
        String html = capturePageHtml();
        if (html == null) {
            return javax.ws.rs.core.Response.serverError().build();
        }
        return javax.ws.rs.core.Response.ok(html)
                .type("text/html; charset=UTF-8")
                .header("Cache-Control", "no-store")
                .build();
    }

    /** What the phone's page reads on load: whether the link is still valid and which photos already arrived. */
    @GET
    @Path("/public/capture/{token}/state")
    @Produces(MediaType.APPLICATION_JSON)
    public Response captureState(@PathParam("token") String token) {
        try {
            PhotoSession session = dao.getPublicPhotoSession(token);
            if (session == null) {
                return Response.ERROR("El enlace expiró. Genera uno nuevo en la consola.");
            }
            Map<String, Object> state = new LinkedHashMap<>();
            state.put("expiresAt", session.getExpiresAt());
            state.put("client", session.getClientPhoto() != null);
            state.put("document", session.getDocumentPhoto() != null);
            state.put("documentBack", session.getDocumentBackPhoto() != null);
            return Response.OK(state);
        } catch (Exception e) {
            logger.error("Error reading a capture link", e);
            return Response.INTERNAL_ERROR();
        }
    }

    @POST
    @Path("/public/capture/{token}/photo")
    @Consumes(MediaType.APPLICATION_JSON)
    @Produces(MediaType.APPLICATION_JSON)
    public Response uploadCapturePhoto(@PathParam("token") String token,
                                       @QueryParam("kind") String kind,
                                       CapturePhotoRequest request) {
        if (request == null || request.getPhoto() == null) {
            return Response.ERROR("Falta la foto");
        }
        try {
            dao.uploadPhotoSessionPhoto(token, kind, request.getPhoto());
            return Response.OK();
        } catch (IllegalArgumentException e) {
            return Response.ERROR(e.getMessage());
        } catch (Exception e) {
            logger.error("Error uploading a photo from a capture link", e);
            return Response.INTERNAL_ERROR();
        }
    }

    private String capturePageHtml() {
        try (InputStream in = TiendaResource.class.getResourceAsStream("/tienda/capture.html")) {
            if (in == null) {
                logger.error("The phone capture page is missing from the plugin resources");
                return null;
            }
            try (Scanner scanner = new Scanner(in, "UTF-8")) {
                scanner.useDelimiter("\\A");
                return scanner.hasNext() ? scanner.next() : "";
            }
        } catch (IOException e) {
            logger.error("Error reading the phone capture page", e);
            return null;
        }
    }

    // ------------------------------------------------------------------- sales

    @GET
    @Path("/private/sales")
    @Produces(MediaType.APPLICATION_JSON)
    public Response listSales(@QueryParam("limit") @DefaultValue("50") int limit,
                              @QueryParam("store") Integer storeId) {
        if (!allowed(PERMISSION_VIEW)) {
            return Response.PERMISSION_DENIED();
        }
        try {
            return Response.OK(dao.listSales(limit, storeId));
        } catch (IllegalArgumentException e) {
            return Response.ERROR(e.getMessage());
        } catch (Exception e) {
            logger.error("Error listing sales", e);
            return Response.INTERNAL_ERROR();
        }
    }

    @POST
    @Path("/private/sales")
    @Consumes(MediaType.APPLICATION_JSON)
    @Produces(MediaType.APPLICATION_JSON)
    public Response sell(SaleRequest request, @QueryParam("store") Integer storeId) {
        if (!allowed(PERMISSION_EDIT)) {
            return Response.PERMISSION_DENIED();
        }
        try {
            return Response.OK(dao.sell(request, storeId));
        } catch (IllegalArgumentException e) {
            return Response.ERROR(e.getMessage());
        } catch (Exception e) {
            logger.error("Error registering sale", e);
            return Response.INTERNAL_ERROR();
        }
    }

    @POST
    @Path("/private/sales/{id}/payments")
    @Consumes(MediaType.APPLICATION_JSON)
    @Produces(MediaType.APPLICATION_JSON)
    public Response addPayment(@PathParam("id") int id, @QueryParam("store") Integer storeId,
                               PaymentRequest request) {
        if (!allowed(PERMISSION_EDIT)) {
            return Response.PERMISSION_DENIED();
        }
        if (request == null) {
            return Response.ERROR("Falta el valor del pago");
        }
        try {
            return Response.OK(dao.addPayment(id, storeId, request.getAmount(), request.getInstallmentNumber(),
                    request.getPaidAt(), request.getReference()));
        } catch (IllegalArgumentException e) {
            return Response.ERROR(e.getMessage());
        } catch (Exception e) {
            logger.error("Error registering a payment", e);
            return Response.INTERNAL_ERROR();
        }
    }

    @GET
    @Path("/private/stats")
    @Produces(MediaType.APPLICATION_JSON)
    public Response stats(@QueryParam("period") @DefaultValue("week") String period,
                          @QueryParam("store") Integer storeId) {
        if (!allowed(PERMISSION_VIEW)) {
            return Response.PERMISSION_DENIED();
        }
        try {
            return Response.OK(dao.stats(period, storeId));
        } catch (IllegalArgumentException e) {
            return Response.ERROR(e.getMessage());
        } catch (Exception e) {
            logger.error("Error computing stats", e);
            return Response.INTERNAL_ERROR();
        }
    }

    private boolean allowed(String permission) {
        SecurityContext context = SecurityContext.get();
        return context != null && context.hasPermission(permission);
    }
}
