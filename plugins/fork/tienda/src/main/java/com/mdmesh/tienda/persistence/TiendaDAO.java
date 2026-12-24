package com.mdmesh.tienda.persistence;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.google.inject.Inject;
import com.google.inject.Singleton;
import com.hmdm.persistence.AgentCommandDAO;
import com.hmdm.persistence.domain.AgentCommand;
import com.hmdm.plugin.service.PluginStatusCache;
import com.hmdm.security.SecurityContext;
import com.mdmesh.tienda.persistence.domain.Client;
import com.mdmesh.tienda.persistence.domain.ClientHistory;
import com.mdmesh.tienda.persistence.domain.ClientPhoto;
import com.mdmesh.tienda.persistence.domain.Installment;
import com.mdmesh.tienda.persistence.domain.Payment;
import com.mdmesh.tienda.persistence.domain.PeriodStats;
import com.mdmesh.tienda.persistence.domain.PhotoSession;
import com.mdmesh.tienda.persistence.domain.PhotoSlot;
import com.mdmesh.tienda.persistence.domain.Product;
import com.mdmesh.tienda.persistence.domain.ProductUnit;
import com.mdmesh.tienda.persistence.domain.Sale;
import com.mdmesh.tienda.persistence.domain.SaleReference;
import com.mdmesh.tienda.persistence.domain.Store;
import com.mdmesh.tienda.persistence.mapper.TiendaMapper;
import com.mdmesh.tienda.rest.json.SaleDocumentRequest;
import com.mdmesh.tienda.rest.json.SaleRequest;
import com.mdmesh.tienda.rest.json.StoreRequest;
import org.mybatis.guice.transactional.Transactional;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.security.SecureRandom;
import java.text.DecimalFormat;
import java.text.DecimalFormatSymbols;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Base64;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * Business logic for shops, stock, clients and sales. The customer is always taken from the security context, never
 * from the request body, and a requested store is validated against the customer before any data is read or written.
 */
@Singleton
public class TiendaDAO {

    private static final Logger logger = LoggerFactory.getLogger(TiendaDAO.class);
    private static final long DAY_MILLIS = 24L * 60L * 60L * 1000L;
    private static final DateTimeFormatter DUE_DATE_FORMAT = DateTimeFormatter.ofPattern("dd/MM/yyyy");
    private static final int MAX_SALES_PAGE = 500;
    private static final int MAX_INSTALLMENTS = 120;
    private static final int MAX_PHOTO_BYTES = 5 * 1024 * 1024;
    private static final int MAX_DOCUMENT_BYTES = 15 * 1024 * 1024;
    private static final long PHOTO_SESSION_TTL = 30L * 60L * 1000L;
    private static final int PHOTO_SESSION_TOKEN_BYTES = 32;
    private static final int MAX_PHOTO_SLOTS = 40;
    private static final String PERMISSION_INITIAL = "plugin_tienda_initial";
    private static final String PERMISSION_DELETE_UNIT = "plugin_tienda_delete_unit";
    private static final ObjectMapper MAPPER = new ObjectMapper();
    private static final SecureRandom RANDOM = new SecureRandom();

    public static final String FREQUENCY_WEEKLY = "weekly";
    public static final String FREQUENCY_BIWEEKLY = "biweekly";
    public static final String FREQUENCY_MONTHLY = "monthly";

    private static final Set<String> FREQUENCIES = new HashSet<>(
            Arrays.asList(FREQUENCY_WEEKLY, FREQUENCY_BIWEEKLY, FREQUENCY_MONTHLY));

    private final TiendaMapper mapper;
    private final AgentCommandDAO agentCommandDAO;
    private final PluginStatusCache pluginStatusCache;

    @Inject
    public TiendaDAO(TiendaMapper mapper, AgentCommandDAO agentCommandDAO, PluginStatusCache pluginStatusCache) {
        this.mapper = mapper;
        this.agentCommandDAO = agentCommandDAO;
        this.pluginStatusCache = pluginStatusCache;
    }

    // ------------------------------------------------------------------ stores

    /** Only a super-admin may create, edit or delete shops. Organization admins work inside the shops they are given. */
    public boolean isStoreSuperAdmin() {
        SecurityContext context = SecurityContext.get();
        return context != null && context.isSuperAdmin();
    }

    public List<Store> listStores() {
        int customerId = customerId();
        SecurityContext context = SecurityContext.get();
        if (context != null && context.isSuperAdmin()) {
            return mapper.listStores(customerId);
        }
        return mapper.listStoresForUser(customerId, userId());
    }

    @Transactional
    public Store addStore(StoreRequest request) {
        requireStoreSuperAdmin();
        if (request == null) {
            throw new IllegalArgumentException("Faltan los datos de la tienda");
        }
        String name = trimmed(request.getName());
        if (name == null) {
            throw new IllegalArgumentException("El nombre de la tienda es obligatorio");
        }
        if (name.length() > 120) {
            throw new IllegalArgumentException("El nombre de la tienda es demasiado largo");
        }
        int customerId = customerId();
        if (mapper.countStoreName(customerId, name, null) > 0) {
            throw new IllegalArgumentException("Ya existe una tienda con ese nombre");
        }

        Store store = new Store();
        store.setCustomerId(customerId);
        applyStoreFields(store, request, name);
        store.setCreatedAt(System.currentTimeMillis());
        mapper.insertStore(store);
        return mapper.getStore(store.getId(), customerId);
    }

    @Transactional
    public void updateStore(StoreRequest request) {
        requireStoreSuperAdmin();
        if (request == null || request.getId() == null) {
            throw new IllegalArgumentException("Falta la tienda a actualizar");
        }
        String name = trimmed(request.getName());
        if (name == null) {
            throw new IllegalArgumentException("El nombre de la tienda es obligatorio");
        }
        if (name.length() > 120) {
            throw new IllegalArgumentException("El nombre de la tienda es demasiado largo");
        }
        int customerId = customerId();
        if (mapper.getStore(request.getId(), customerId) == null) {
            throw new IllegalArgumentException("La tienda no existe");
        }
        if (mapper.countStoreName(customerId, name, request.getId()) > 0) {
            throw new IllegalArgumentException("Ya existe una tienda con ese nombre");
        }

        Store store = new Store();
        store.setId(request.getId());
        store.setCustomerId(customerId);
        applyStoreFields(store, request, name);
        if (mapper.updateStore(store) == 0) {
            throw new IllegalArgumentException("La tienda no existe");
        }
    }

    private void applyStoreFields(Store store, StoreRequest request, String name) {
        store.setName(name);
        store.setAddress(trimmed(request.getAddress()));
        store.setPhone(trimmed(request.getPhone()));
        store.setPaymentBank(trimmed(request.getPaymentBank()));
        store.setPaymentPhone(trimmed(request.getPaymentPhone()));
        store.setPaymentId(trimmed(request.getPaymentId()));
        store.setPaymentHolder(trimmed(request.getPaymentHolder()));
        String kioskName = trimmed(request.getKioskName());
        if (kioskName != null && kioskName.length() > 120) {
            throw new IllegalArgumentException("El nombre del kiosko es demasiado largo");
        }
        store.setKioskName(kioskName);
        String kioskPhone = trimmed(request.getKioskPhone());
        if (kioskPhone != null && kioskPhone.length() > 60) {
            throw new IllegalArgumentException("El teléfono de contacto del kiosko es demasiado largo");
        }
        store.setKioskPhone(kioskPhone);
    }

    @Transactional
    public void deleteStore(int id) {
        requireStoreSuperAdmin();
        mapper.deleteStore(id, customerId());
    }

    public List<Integer> listStoreAdmins(int storeId) {
        requireStoreSuperAdmin();
        int customerId = customerId();
        if (mapper.getStore(storeId, customerId) == null) {
            throw new IllegalArgumentException("La tienda no existe");
        }
        return mapper.listStoreAdminIds(storeId, customerId);
    }

    @Transactional
    public void updateStoreAdmins(int storeId, List<Integer> userIds) {
        requireStoreSuperAdmin();
        int customerId = customerId();
        if (mapper.getStore(storeId, customerId) == null) {
            throw new IllegalArgumentException("La tienda no existe");
        }
        mapper.deleteStoreAdmins(storeId);
        if (userIds == null) {
            return;
        }
        Set<Integer> unique = new HashSet<>();
        for (Integer id : userIds) {
            if (id == null || !unique.add(id)) {
                continue;
            }
            if (mapper.countCustomerUser(customerId, id) == 0) {
                throw new IllegalArgumentException("El usuario no pertenece a esta organización");
            }
            mapper.insertStoreAdmin(storeId, id);
        }
    }

    // ---------------------------------------------------------------- products

    public List<Product> listProducts(Integer requestedStore) {
        int customerId = customerId();
        int storeId = resolveStoreId(requestedStore, customerId);
        List<Product> products = mapper.listProducts(customerId, storeId);
        if (products != null) {
            for (Product product : products) {
                enrichProduct(product, customerId, storeId);
            }
        }
        return products;
    }

    public Product getProduct(int id, Integer requestedStore) {
        int customerId = customerId();
        int storeId = resolveStoreId(requestedStore, customerId);
        Product product = mapper.getProduct(id, customerId, storeId);
        if (product != null) {
            enrichProduct(product, customerId, storeId);
        }
        return product;
    }

    /** Fills the individual units (and the stock derived from them) of a product. */
    private void enrichProduct(Product product, int customerId, int storeId) {
        List<ProductUnit> units = mapper.listUnits(product.getId(), customerId, storeId);
        if (units == null) {
            units = Collections.emptyList();
        }
        product.setUnits(units);
        if (!units.isEmpty()) {
            int available = 0;
            String firstImei = null;
            for (ProductUnit unit : units) {
                if (ProductUnit.STATUS_AVAILABLE.equals(unit.getStatus())) {
                    available++;
                    if (firstImei == null && trimmed(unit.getImei()) != null) {
                        firstImei = unit.getImei();
                    }
                }
            }
            product.setQuantity(available);
            if (trimmed(product.getImei()) == null && firstImei != null) {
                product.setImei(firstImei);
            }
        }
    }

    @Transactional
    public Product addProduct(Product product, Integer requestedStore) {
        if (product == null) {
            throw new IllegalArgumentException("Faltan los datos del celular");
        }
        int customerId = customerId();
        int storeId = resolveStoreId(requestedStore, customerId);
        BigDecimal requestedInitial = product.getInitialPayment();
        normalize(product);
        if (!canEditInitial() && requestedInitial != null && money(requestedInitial).signum() != 0) {
            throw new IllegalArgumentException(
                    "Solo un administrador o super administrador puede definir el pago inicial");
        }
        long now = System.currentTimeMillis();
        List<ProductUnit> newUnits = prepareUnits(product.getUnits(), customerId, storeId, now);
        if (!newUnits.isEmpty()) {
            product.setQuantity(newUnits.size());
            if (trimmed(product.getImei()) == null) {
                product.setImei(newUnits.get(0).getImei());
            }
        }
        product.setCustomerId(customerId);
        product.setStoreId(storeId);
        if (product.getCreatedAt() <= 0) {
            product.setCreatedAt(now);
        }
        mapper.insertProduct(product);
        for (ProductUnit unit : newUnits) {
            unit.setProductId(product.getId());
            mapper.insertUnit(unit);
        }
        return getProduct(product.getId(), requestedStore);
    }

    @Transactional
    public void updateProduct(Product product, Integer requestedStore) {
        if (product == null || product.getId() == null) {
            throw new IllegalArgumentException("Falta el producto a actualizar");
        }
        int customerId = customerId();
        int storeId = resolveStoreId(requestedStore, customerId);
        Product stored = mapper.getProduct(product.getId(), customerId, storeId);
        if (stored == null) {
            throw new IllegalArgumentException("El producto no existe");
        }
        BigDecimal requestedInitial = product.getInitialPayment();
        normalize(product);
        if (!canEditInitial()) {
            BigDecimal storedInitial = money(stored.getInitialPayment());
            if (requestedInitial != null && money(requestedInitial).compareTo(storedInitial) != 0) {
                throw new IllegalArgumentException(
                        "Solo un administrador o super administrador puede cambiar el pago inicial");
            }
            product.setInitialPayment(storedInitial);
        }
        long now = System.currentTimeMillis();
        List<ProductUnit> newUnits = prepareUnits(product.getUnits(), customerId, storeId, now);
        if (!newUnits.isEmpty() && trimmed(product.getImei()) == null) {
            product.setImei(newUnits.get(0).getImei());
        }
        product.setCustomerId(customerId);
        product.setStoreId(storeId);
        if (mapper.updateProduct(product) == 0) {
            throw new IllegalArgumentException("El producto no existe");
        }
        for (ProductUnit unit : newUnits) {
            unit.setProductId(product.getId());
            mapper.insertUnit(unit);
        }
        mapper.syncProductQuantityFromUnits(product.getId(), customerId, storeId);
    }

    @Transactional
    public void deleteProduct(int id, Integer requestedStore) {
        int customerId = customerId();
        mapper.deleteProduct(id, customerId, resolveStoreId(requestedStore, customerId));
    }

    /** Removes one registered phone unit. Only admins and super-admins hold the permission; sales keep their IMEI. */
    @Transactional
    public void deleteUnit(int unitId, Integer requestedStore) {
        SecurityContext context = SecurityContext.get();
        if (context == null || !context.hasPermission(PERMISSION_DELETE_UNIT)) {
            throw new IllegalArgumentException("No tienes permiso para eliminar unidades");
        }
        int customerId = customerId();
        int storeId = resolveStoreId(requestedStore, customerId);
        ProductUnit unit = mapper.getUnit(unitId, customerId, storeId);
        if (unit == null) {
            throw new IllegalArgumentException("La unidad no existe");
        }
        if (mapper.deleteUnit(unitId, customerId, storeId) == 0) {
            throw new IllegalArgumentException("La unidad no existe");
        }
        if (mapper.listUnits(unit.getProductId(), customerId, storeId).isEmpty()) {
            mapper.clearProductUnits(unit.getProductId(), customerId, storeId);
        } else {
            mapper.syncProductQuantityFromUnits(unit.getProductId(), customerId, storeId);
            mapper.syncProductImeiFromUnits(unit.getProductId(), customerId, storeId);
        }
    }

    /** Validates and prepares the new units of a product (those without an id). */
    private List<ProductUnit> prepareUnits(List<ProductUnit> input, int customerId, int storeId, long now) {
        if (input == null || input.isEmpty()) {
            return Collections.emptyList();
        }
        List<ProductUnit> result = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        for (ProductUnit unit : input) {
            if (unit == null || unit.getId() != null) {
                continue;
            }
            String imei = trimmed(unit.getImei());
            if (imei == null) {
                throw new IllegalArgumentException("El IMEI de cada celular es obligatorio");
            }
            if (imei.length() > 40) {
                throw new IllegalArgumentException("El IMEI es demasiado largo");
            }
            String key = imei.toLowerCase(Locale.ROOT);
            if (!seen.add(key)) {
                throw new IllegalArgumentException("El IMEI " + imei + " está repetido en el mismo registro");
            }
            if (trimmed(unit.getImeiPhoto()) == null) {
                throw new IllegalArgumentException("La foto del IMEI " + imei + " es obligatoria");
            }
            Photo photo = parsePhoto(unit.getImeiPhoto(), "la foto del IMEI");
            if (photo == null) {
                throw new IllegalArgumentException("La foto del IMEI " + imei + " es obligatoria");
            }
            if (mapper.countUnitImei(customerId, storeId, imei, null) > 0) {
                throw new IllegalArgumentException("Ya existe un celular con el IMEI " + imei + " en esta tienda");
            }
            unit.setCustomerId(customerId);
            unit.setStoreId(storeId);
            unit.setImei(imei);
            unit.setStatus(ProductUnit.STATUS_AVAILABLE);
            unit.setSaleId(null);
            unit.setCreatedAt(now);
            unit.setImeiPhotoContentType(photo.contentType);
            unit.setImeiPhotoData(photo.data);
            result.add(unit);
        }
        return result;
    }

    public ClientPhoto getUnitPhoto(int unitId, Integer requestedStore) {
        int customerId = customerId();
        int storeId = resolveStoreId(requestedStore, customerId);
        if (mapper.getUnit(unitId, customerId, storeId) == null) {
            return null;
        }
        ClientPhoto photo = mapper.getUnitPhoto(unitId, customerId, storeId);
        if (photo == null || photo.getData() == null) {
            return null;
        }
        return photo;
    }

    // ----------------------------------------------------------------- clients

    public List<Client> listClients(Integer requestedStore) {
        int customerId = customerId();
        return mapper.listClients(customerId, resolveStoreId(requestedStore, customerId));
    }

    public Client getClient(int id, Integer requestedStore) {
        int customerId = customerId();
        return mapper.getClient(id, customerId, resolveStoreId(requestedStore, customerId));
    }

    @Transactional
    public Client addClient(Client client, Integer requestedStore) {
        int customerId = customerId();
        int storeId = resolveStoreId(requestedStore, customerId);
        normalizeClient(client, true);
        if (mapper.findClientByDocument(customerId, storeId, client.getDocumentNumber()) != null) {
            throw new IllegalArgumentException("Ya existe un cliente con ese documento en esta tienda");
        }
        client.setCustomerId(customerId);
        client.setStoreId(storeId);
        client.setCreatedAt(System.currentTimeMillis());
        client.setUpdatedAt(client.getCreatedAt());
        mapper.insertClient(client);
        savePhotos(client);
        return mapper.getClient(client.getId(), customerId, storeId);
    }

    @Transactional
    public Client updateClient(Client client, Integer requestedStore) {
        if (client == null || client.getId() == null) {
            throw new IllegalArgumentException("Falta el cliente a actualizar");
        }
        int customerId = customerId();
        int storeId = resolveStoreId(requestedStore, customerId);
        normalizeClient(client, false);
        Client stored = mapper.getClient(client.getId(), customerId, storeId);
        if (stored == null) {
            throw new IllegalArgumentException("El cliente no existe");
        }
        Client sameDocument = mapper.findClientByDocument(customerId, storeId, client.getDocumentNumber());
        if (sameDocument != null && !sameDocument.getId().equals(client.getId())) {
            throw new IllegalArgumentException("Ya existe otro cliente con ese documento en esta tienda");
        }
        client.setCustomerId(customerId);
        client.setStoreId(storeId);
        client.setUpdatedAt(System.currentTimeMillis());
        mapper.updateClient(client);
        savePhotos(client);
        return mapper.getClient(client.getId(), customerId, storeId);
    }

    @Transactional
    public void deleteClient(int id, Integer requestedStore) {
        int customerId = customerId();
        mapper.deleteClient(id, customerId, resolveStoreId(requestedStore, customerId));
    }

    public ClientPhoto getClientPhoto(int clientId, String kind, Integer requestedStore) {
        int customerId = customerId();
        int storeId = resolveStoreId(requestedStore, customerId);
        if (mapper.getClient(clientId, customerId, storeId) == null) {
            return null;
        }
        return mapper.getClientPhoto(clientId, normalizePhotoKind(kind));
    }

    // ------------------------------------------------------- mobile photo sessions

    /** A console user opens a session, shows the phone its link, and polls it while the photos arrive. */
    public PhotoSession createPhotoSession() {
        return createPhotoSession(null);
    }

    /**
     * Opens a phone capture session. With no slots it is the legacy three-photo client session; with slots the phone
     * shows one card per slot (IMEI photos, reference cédula copies, and so on) and the console reads them back by key.
     */
    public PhotoSession createPhotoSession(List<PhotoSlot> requestedSlots) {
        long now = System.currentTimeMillis();
        mapper.deleteExpiredPhotoSessions(now);

        List<PhotoSlot> slots = normalizePhotoSlots(requestedSlots);
        PhotoSession session = new PhotoSession();
        session.setToken(newPhotoSessionToken());
        session.setCustomerId(customerId());
        session.setUserId(userId());
        session.setCreatedAt(now);
        session.setExpiresAt(now + PHOTO_SESSION_TTL);
        if (slots != null) {
            session.setSlots(slots);
            session.setPhotos(new HashMap<String, String>());
            session.setSlotsJson(toJson(slots));
            session.setPhotosJson(toJson(session.getPhotos()));
        }
        mapper.insertPhotoSession(session);
        return session;
    }

    private List<PhotoSlot> normalizePhotoSlots(List<PhotoSlot> input) {
        if (input == null || input.isEmpty()) {
            return null;
        }
        if (input.size() > MAX_PHOTO_SLOTS) {
            throw new IllegalArgumentException("Demasiadas fotos en un solo enlace");
        }
        List<PhotoSlot> result = new ArrayList<>();
        Set<String> keys = new HashSet<>();
        for (PhotoSlot slot : input) {
            if (slot == null) {
                continue;
            }
            String key = trimmed(slot.getKey());
            if (key == null || !key.matches("[A-Za-z0-9_-]{1,64}")) {
                throw new IllegalArgumentException("Identificador de foto inválido");
            }
            if (!keys.add(key)) {
                throw new IllegalArgumentException("Identificador de foto repetido: " + key);
            }
            String title = trimmed(slot.getTitle());
            if (title == null) {
                title = "Foto";
            }
            if (title.length() > 120) {
                throw new IllegalArgumentException("El título de la foto es demasiado largo");
            }
            String hint = trimmed(slot.getHint());
            if (hint != null && hint.length() > 500) {
                throw new IllegalArgumentException("La indicación de la foto es demasiado larga");
            }
            String facing = "user".equalsIgnoreCase(trimmed(slot.getFacing())) ? "user" : "environment";
            result.add(new PhotoSlot(key, title, hint, facing));
        }
        if (result.isEmpty()) {
            throw new IllegalArgumentException("El enlace no tiene fotos para tomar");
        }
        return result;
    }

    private void hydratePhotoSession(PhotoSession session) {
        if (session == null) {
            return;
        }
        String slotsJson = trimmed(session.getSlotsJson());
        if (slotsJson != null) {
            try {
                List<PhotoSlot> slots = MAPPER.readValue(slotsJson, new TypeReference<List<PhotoSlot>>() { });
                session.setSlots(slots);
                String photosJson = trimmed(session.getPhotosJson());
                Map<String, String> photos = photosJson == null
                        ? new HashMap<String, String>()
                        : MAPPER.readValue(photosJson, new TypeReference<Map<String, String>>() { });
                session.setPhotos(photos);
            } catch (Exception e) {
                throw new IllegalArgumentException("La sesión de fotos no es válida");
            }
        }
    }

    private String toJson(Object value) {
        try {
            return MAPPER.writeValueAsString(value);
        } catch (Exception e) {
            throw new IllegalArgumentException("No se pudo guardar la sesión de fotos");
        }
    }

    /** The session as the console may see it: same organization and same user that created it. */
    public PhotoSession getPhotoSession(String token) {
        PhotoSession session = currentPhotoSession(token);
        if (session == null) {
            return null;
        }
        if (session.getCustomerId() != customerId() || session.getUserId() != userId()) {
            return null;
        }
        return session;
    }

    /** The session as the phone's link may see it: the unguessable token is the only credential. */
    public PhotoSession getPublicPhotoSession(String token) {
        return currentPhotoSession(token);
    }

    /** Store one photo uploaded from the phone. The token is validated before anything is written. */
    public void uploadPhotoSessionPhoto(String token, String kind, String dataUrl) {
        PhotoSession session = currentPhotoSession(token);
        if (session == null) {
            throw new IllegalArgumentException("El enlace no existe o expiró. Genera uno nuevo en la consola.");
        }
        String photo = normalizedPhotoDataUrl(dataUrl, "la foto");
        if (session.getSlots() != null) {
            String key = trimmed(kind);
            boolean allowed = false;
            for (PhotoSlot slot : session.getSlots()) {
                if (slot.getKey() != null && slot.getKey().equals(key)) {
                    allowed = true;
                    break;
                }
            }
            if (!allowed) {
                throw new IllegalArgumentException("Tipo de foto inválido");
            }
            Map<String, String> photos = session.getPhotos() == null
                    ? new HashMap<String, String>()
                    : new HashMap<>(session.getPhotos());
            photos.put(key, photo);
            mapper.setPhotoSessionPhotos(session.getToken(), toJson(photos));
            return;
        }
        String photoKind = normalizePhotoKind(kind);
        if ("client".equals(photoKind)) {
            mapper.setPhotoSessionClient(session.getToken(), photo);
        } else if ("document".equals(photoKind)) {
            mapper.setPhotoSessionDocument(session.getToken(), photo);
        } else {
            mapper.setPhotoSessionDocumentBack(session.getToken(), photo);
        }
    }

    private PhotoSession currentPhotoSession(String token) {
        String value = trimmed(token);
        if (value == null || value.length() > 128) {
            return null;
        }
        PhotoSession session = mapper.getPhotoSession(value);
        if (session == null) {
            return null;
        }
        if (session.getExpiresAt() < System.currentTimeMillis()) {
            mapper.deletePhotoSession(value);
            return null;
        }
        hydratePhotoSession(session);
        return session;
    }

    private String newPhotoSessionToken() {
        byte[] bytes = new byte[PHOTO_SESSION_TOKEN_BYTES];
        RANDOM.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    private String normalizedPhotoDataUrl(String dataUrl, String label) {
        Photo photo = parsePhoto(dataUrl, label);
        if (photo == null) {
            throw new IllegalArgumentException("Falta " + label);
        }
        return "data:" + photo.contentType + ";base64," + photo.data;
    }

    // ------------------------------------------------------------------- sales

    public List<Sale> listSales(int limit, Integer requestedStore) {
        return listSales(limit, requestedStore, null, null, null, null, null, null, null, null);
    }

    public List<Sale> listSales(int limit, Integer requestedStore, Long from, Long to, Integer clientId,
                                Integer productId, String frequency, Boolean cash, Boolean onlyWithBalance,
                                String query) {
        int customerId = customerId();
        int storeId = resolveStoreId(requestedStore, customerId);
        // limit <= 0 means every sale (the statistics page lists all sales, with no cutoff or cap).
        List<Sale> rows = limit <= 0
                ? mapper.listAllSales(customerId, storeId)
                : mapper.listSales(customerId, storeId, Math.min(limit, MAX_SALES_PAGE));
        if (rows == null) {
            return Collections.emptyList();
        }
        String needle = query == null ? null : query.trim().toLowerCase(Locale.ROOT);
        if (needle != null && needle.isEmpty()) {
            needle = null;
        }
        String freq = trimmed(frequency);
        List<Sale> result = new ArrayList<>();
        for (Sale sale : rows) {
            if (from != null && sale.getSoldAt() < from) {
                continue;
            }
            if (to != null && sale.getSoldAt() > to) {
                continue;
            }
            if (clientId != null && (sale.getClientId() == null || !sale.getClientId().equals(clientId))) {
                continue;
            }
            if (productId != null && (sale.getProductId() == null || !sale.getProductId().equals(productId))) {
                continue;
            }
            if (freq != null && !freq.equalsIgnoreCase(sale.getFrequency())) {
                continue;
            }
            if (cash != null && sale.isCash() != cash) {
                continue;
            }
            if (Boolean.TRUE.equals(onlyWithBalance)
                    && (sale.getBalance() == null || sale.getBalance().signum() <= 0)) {
                continue;
            }
            if (needle != null && !matchesSale(sale, needle)) {
                continue;
            }
            result.add(sale);
        }
        return result;
    }

    private boolean matchesSale(Sale sale, String needle) {
        return contains(sale.getProductName(), needle)
                || contains(sale.getClientName(), needle)
                || contains(sale.getDocumentNumber(), needle)
                || contains(sale.getUnitImei(), needle);
    }

    private static boolean contains(String value, String needle) {
        return value != null && value.toLowerCase(Locale.ROOT).contains(needle);
    }

    @Transactional
    public Sale sell(SaleRequest request, Integer requestedStore) {
        if (request == null || request.getProductId() == null) {
            throw new IllegalArgumentException("Falta el producto a vender");
        }
        int customerId = customerId();
        int storeId = resolveStoreId(requestedStore, customerId);
        Product product = mapper.getProduct(request.getProductId(), customerId, storeId);
        if (product == null) {
            throw new IllegalArgumentException("El producto no existe");
        }
        if (!product.isForSale()) {
            throw new IllegalArgumentException("Este celular no está habilitado para la venta");
        }

        List<ProductUnit> units = mapper.listUnits(product.getId(), customerId, storeId);
        boolean unitManaged = units != null && !units.isEmpty();
        ProductUnit soldUnit = null;
        int quantity;
        if (unitManaged) {
            if (request.getUnitId() == null) {
                throw new IllegalArgumentException("Selecciona el celular (IMEI) que se vende");
            }
            for (ProductUnit unit : units) {
                if (unit.getId() != null && unit.getId().equals(request.getUnitId())) {
                    soldUnit = unit;
                    break;
                }
            }
            if (soldUnit == null) {
                throw new IllegalArgumentException("El celular seleccionado no existe");
            }
            if (!ProductUnit.STATUS_AVAILABLE.equals(soldUnit.getStatus())) {
                throw new IllegalArgumentException("Ese celular ya fue vendido");
            }
            quantity = 1;
        } else {
            quantity = request.getQuantity() <= 0 ? 1 : request.getQuantity();
            if (product.getQuantity() < quantity) {
                throw new IllegalArgumentException("No hay stock suficiente para esa cantidad");
            }
        }

        long now = System.currentTimeMillis();
        long soldAt = request.getSoldAt() == null || request.getSoldAt() <= 0 ? now : request.getSoldAt();
        List<SaleReference> references = prepareReferences(request.getReferences(), customerId, storeId, now);
        Client client = resolveSaleClient(request, customerId, storeId);

        BigDecimal unitSale = request.getUnitSalePrice() != null
                ? request.getUnitSalePrice()
                : product.getSalePrice();
        if (unitSale == null || unitSale.signum() < 0) {
            unitSale = BigDecimal.ZERO;
        }
        BigDecimal unitPurchase = product.getPurchasePrice() == null
                ? BigDecimal.ZERO
                : product.getPurchasePrice();
        BigDecimal unitsCount = BigDecimal.valueOf(quantity);
        BigDecimal total = unitSale.multiply(unitsCount);

        boolean cash = request.isCash();
        String frequency = normalizeFrequency(
                request.getFrequency() == null ? product.getFrequency() : request.getFrequency());
        int installments;
        BigDecimal initialPayment;
        if (cash) {
            installments = 0;
            initialPayment = money(total);
        } else {
            // The shop's plans: weekly 18, biweekly 9, monthly 5 installments, always separate from the down payment.
            installments = planInstallments(frequency);
            BigDecimal productInitial = money(product.getInitialPayment());
            if (request.getInitialPayment() == null) {
                initialPayment = productInitial;
            } else {
                initialPayment = money(request.getInitialPayment());
                if (!canEditInitial() && initialPayment.compareTo(productInitial) != 0) {
                    throw new IllegalArgumentException(
                            "Solo un administrador o super administrador puede cambiar el pago inicial");
                }
            }
            if (initialPayment.signum() < 0) {
                throw new IllegalArgumentException("El pago inicial no puede ser negativo");
            }
            if (initialPayment.compareTo(total) > 0) {
                throw new IllegalArgumentException("El pago inicial no puede superar el total de la venta");
            }
        }
        BigDecimal financed = cash ? BigDecimal.ZERO : total.subtract(initialPayment);
        BigDecimal installmentAmount = cash || installments == 0
                ? BigDecimal.ZERO
                : financed.divide(BigDecimal.valueOf(installments), 2, RoundingMode.HALF_UP);

        String initialReference = trimmed(request.getInitialPaymentReference());
        boolean initialPaid = cash || Boolean.TRUE.equals(request.getInitialPaid());
        if (!cash && initialPaid && initialPayment.signum() > 0 && initialReference == null) {
            throw new IllegalArgumentException("El número de referencia del pago inicial es obligatorio");
        }

        Sale sale = new Sale();
        sale.setCustomerId(customerId);
        sale.setStoreId(storeId);
        sale.setProductId(product.getId());
        sale.setProductName(product.getName());
        sale.setQuantity(quantity);
        sale.setUnitSalePrice(unitSale);
        sale.setUnitPurchasePrice(unitPurchase);
        sale.setTotal(total);
        sale.setProfit(unitSale.subtract(unitPurchase).multiply(unitsCount));
        sale.setClientId(client == null ? null : client.getId());
        sale.setClientName(client == null ? null : client.getFullName());
        sale.setDocumentNumber(client == null ? null : client.getDocumentNumber());
        sale.setInstallments(installments);
        sale.setFrequency(frequency);
        sale.setInstallmentAmount(installmentAmount);
        sale.setInitialPayment(initialPayment);
        sale.setCash(cash);
        sale.setUnitId(soldUnit == null ? null : soldUnit.getId());
        sale.setUnitImei(soldUnit == null ? null : soldUnit.getImei());
        sale.setSoldAt(soldAt);

        mapper.insertSale(sale);

        if (unitManaged) {
            if (mapper.markUnitSold(soldUnit.getId(), customerId, storeId, sale.getId(), soldAt) == 0) {
                throw new IllegalArgumentException("Ese celular ya fue vendido");
            }
            mapper.syncProductQuantityFromUnits(product.getId(), customerId, storeId);
        } else if (mapper.decrementStock(product.getId(), customerId, storeId, quantity) == 0) {
            throw new IllegalArgumentException("No hay stock suficiente para esa cantidad");
        }

        for (SaleReference reference : references) {
            reference.setSaleId(sale.getId());
            mapper.insertSaleReference(reference);
        }

        if (cash || (initialPaid && initialPayment.signum() > 0)) {
            BigDecimal paymentAmount = cash ? total : initialPayment;
            Payment payment = new Payment();
            payment.setCustomerId(customerId);
            payment.setStoreId(storeId);
            payment.setSaleId(sale.getId());
            payment.setInstallmentNumber(0);
            payment.setAmount(paymentAmount);
            payment.setReference(initialReference != null ? initialReference : "Contado");
            payment.setPaidAt(request.getInitialPaidAt() == null || request.getInitialPaidAt() <= 0
                    ? soldAt
                    : request.getInitialPaidAt());
            mapper.insertPayment(payment);
        }
        return sale;
    }

    /** Validates the three personal references and parses their identity-document photos. */
    private List<SaleReference> prepareReferences(List<SaleReference> input, int customerId, int storeId, long now) {
        if (input == null || input.size() != 3) {
            throw new IllegalArgumentException("Se deben registrar las 3 referencias personales de la venta");
        }
        List<SaleReference> result = new ArrayList<>();
        for (int index = 0; index < 3; index++) {
            SaleReference source = input.get(index);
            int position = index + 1;
            if (source == null) {
                throw new IllegalArgumentException("Falta la referencia personal " + position);
            }
            String fullName = trimmed(source.getFullName());
            if (fullName == null) {
                throw new IllegalArgumentException("El nombre de la referencia " + position + " es obligatorio");
            }
            if (fullName.length() > 200) {
                throw new IllegalArgumentException("El nombre de la referencia " + position + " es demasiado largo");
            }
            String phone = trimmed(source.getPhone());
            if (phone == null) {
                throw new IllegalArgumentException("El teléfono de la referencia " + position + " es obligatorio");
            }
            if (phone.length() > 40) {
                throw new IllegalArgumentException("El teléfono de la referencia " + position + " es demasiado largo");
            }
            String document = trimmed(source.getDocumentNumber());
            if (document == null) {
                throw new IllegalArgumentException("La cédula de la referencia " + position + " es obligatoria");
            }
            if (document.length() > 80) {
                throw new IllegalArgumentException("La cédula de la referencia " + position + " es demasiado larga");
            }
            String relationship = trimmed(source.getRelationship());
            if (relationship == null) {
                throw new IllegalArgumentException("El parentesco de la referencia " + position + " es obligatorio");
            }
            if (relationship.length() > 80) {
                throw new IllegalArgumentException("El parentesco de la referencia " + position + " es demasiado largo");
            }
            if (trimmed(source.getPhoto()) == null) {
                throw new IllegalArgumentException(
                        "La copia de cédula de la referencia " + position + " es obligatoria");
            }
            Photo photo = parsePhoto(source.getPhoto(), "la copia de cédula de la referencia " + position);
            if (photo == null) {
                throw new IllegalArgumentException(
                        "La copia de cédula de la referencia " + position + " es obligatoria");
            }
            SaleReference reference = new SaleReference();
            reference.setCustomerId(customerId);
            reference.setStoreId(storeId);
            reference.setPosition(position);
            reference.setFullName(fullName);
            reference.setPhone(phone);
            reference.setDocumentNumber(document);
            reference.setRelationship(relationship);
            reference.setPhotoContentType(photo.contentType);
            reference.setPhotoData(photo.data);
            reference.setCreatedAt(now);
            result.add(reference);
        }
        return result;
    }

    public Sale getSaleDetails(int id, Integer requestedStore) {
        int customerId = customerId();
        int storeId = resolveStoreId(requestedStore, customerId);
        Sale sale = mapper.getSale(id, customerId, storeId);
        if (sale == null) {
            throw new IllegalArgumentException("La venta no existe");
        }
        buildSchedule(sale, customerId, storeId);
        BigDecimal paid = money(sale.getPaid());
        BigDecimal balance = money(sale.getTotal()).subtract(paid);
        if (balance.signum() < 0) {
            balance = BigDecimal.ZERO;
        }
        sale.setBalance(balance);
        sale.setReferences(mapper.listSaleReferences(id, customerId, storeId));
        return sale;
    }

    public PeriodStats stats(String period, Integer requestedStore) {
        String normalized = "biweekly".equalsIgnoreCase(period) ? "biweekly"
                : "month".equalsIgnoreCase(period) ? "month"
                : "week";
        long days = "biweekly".equals(normalized) ? 15L : "month".equals(normalized) ? 30L : 7L;

        long to = System.currentTimeMillis();
        long from = to - days * DAY_MILLIS;

        int customerId = customerId();
        PeriodStats stats = mapper.aggregate(customerId, resolveStoreId(requestedStore, customerId), from);
        if (stats == null) {
            stats = new PeriodStats();
        }
        stats.setPeriod(normalized);
        stats.setFrom(from);
        stats.setTo(to);
        if (stats.getRevenue() == null) {
            stats.setRevenue(BigDecimal.ZERO);
        }
        if (stats.getProfit() == null) {
            stats.setProfit(BigDecimal.ZERO);
        }
        return stats;
    }

    // -------------------------------------------------------- client history and payments

    public ClientHistory getClientHistory(int clientId, Integer requestedStore) {
        int customerId = customerId();
        int storeId = resolveStoreId(requestedStore, customerId);
        if (mapper.getClient(clientId, customerId, storeId) == null) {
            throw new IllegalArgumentException("El cliente no existe");
        }

        List<Sale> sales = mapper.listSalesByClient(customerId, storeId, clientId);
        BigDecimal totalPurchased = BigDecimal.ZERO;
        BigDecimal totalPaid = BigDecimal.ZERO;
        BigDecimal totalDue = BigDecimal.ZERO;
        for (Sale sale : sales) {
            buildSchedule(sale, customerId, storeId);
            BigDecimal paid = money(sale.getPaid());
            BigDecimal total = money(sale.getTotal());
            BigDecimal balance = total.subtract(paid);
            if (balance.signum() < 0) {
                balance = BigDecimal.ZERO;
            }
            sale.setBalance(balance);
            totalPurchased = totalPurchased.add(total);
            totalPaid = totalPaid.add(paid);
            totalDue = totalDue.add(balance);
        }

        ClientHistory history = new ClientHistory();
        history.setSales(sales);
        history.setTotalPurchased(money(totalPurchased));
        history.setTotalPaid(money(totalPaid));
        history.setTotalDue(money(totalDue));
        return history;
    }

    @Transactional
    public Sale addPayment(int saleId, Integer requestedStore, BigDecimal amount, Integer installmentNumber,
                           Long paidAt, String reference) {
        if (amount == null || amount.signum() <= 0) {
            throw new IllegalArgumentException("El pago debe ser mayor que cero");
        }
        if (installmentNumber == null || installmentNumber < 0) {
            throw new IllegalArgumentException("Selecciona la cuota que se está pagando");
        }
        String receipt = trimmed(reference);
        if (receipt == null) {
            throw new IllegalArgumentException("El número de referencia del pago es obligatorio");
        }

        int customerId = customerId();
        int storeId = resolveStoreId(requestedStore, customerId);
        Sale sale = mapper.getSale(saleId, customerId, storeId);
        if (sale == null) {
            throw new IllegalArgumentException("La venta no existe");
        }
        buildSchedule(sale, customerId, storeId);
        Installment target = null;
        for (Installment installment : sale.getSchedule()) {
            if (installment.getNumber() == installmentNumber) {
                target = installment;
                break;
            }
        }
        if (target == null) {
            throw new IllegalArgumentException("La cuota seleccionada no existe");
        }
        if (target.getBalance().signum() <= 0) {
            throw new IllegalArgumentException("Esa cuota ya está pagada");
        }
        BigDecimal value = money(amount);
        if (value.compareTo(target.getBalance()) > 0) {
            throw new IllegalArgumentException(
                    "El pago supera el saldo de esa cuota (" + target.getBalance().toPlainString() + ")");
        }

        Payment payment = new Payment();
        payment.setCustomerId(customerId);
        payment.setStoreId(storeId);
        payment.setSaleId(saleId);
        payment.setInstallmentNumber(installmentNumber);
        payment.setAmount(value);
        payment.setReference(receipt);
        long paidTimestamp = paidAt == null || paidAt <= 0 ? System.currentTimeMillis() : paidAt;
        payment.setPaidAt(paidTimestamp);
        mapper.insertPayment(payment);
        Sale updated = mapper.getSale(saleId, customerId, storeId);
        if (updated != null) {
            buildSchedule(updated, customerId, storeId);
            maybeUnlockAfterPayment(updated, customerId, storeId, System.currentTimeMillis());
        }
        return updated;
    }

    /**
     * After a payment, if the sale had an automatic lock-kiosk block and no overdue installment remains unpaid,
     * sends kiosk.exit so the phone goes back to its normal state automatically.
     */
    private void maybeUnlockAfterPayment(Sale sale, int customerId, int storeId, long now) {
        Long blockedAt = mapper.latestPaymentActionSentAt(sale.getId(), "blocked");
        if (blockedAt == null) {
            return;
        }
        Long unblockedAt = mapper.latestPaymentActionSentAt(sale.getId(), "unblocked");
        if (unblockedAt != null && unblockedAt >= blockedAt) {
            return;
        }
        for (Installment installment : sale.getSchedule()) {
            BigDecimal balance = installment.getBalance();
            if (balance != null && balance.signum() > 0 && now >= installment.getDueAt() + DAY_MILLIS) {
                return; // Another overdue installment is still unpaid: keep the device blocked.
            }
        }
        String imei = trimmed(sale.getUnitImei());
        if (imei == null) {
            return;
        }
        String deviceNumber = mapper.findDeviceNumberByImei(customerId, imei);
        if (deviceNumber == null) {
            return;
        }
        int commandId = queueCommand(deviceNumber, "kiosk.exit", null, null, now);
        if (commandId <= 0) {
            return;
        }
        int updated = mapper.updatePaymentAction(sale.getId(), 0, "unblocked", deviceNumber, commandId, now);
        if (updated == 0) {
            mapper.insertPaymentAction(customerId, storeId, sale.getId(), 0, "unblocked", deviceNumber,
                    commandId, now);
        }
        logger.info("Unblocked device {} after payment on sale {}", deviceNumber, sale.getId());
    }

    /** Adds the down payment (when any) and every installment, with its due date, paid amount and status. */
    private void buildSchedule(Sale sale, int customerId, int storeId) {
        List<Payment> payments = mapper.listPaymentsForSale(sale.getId(), customerId, storeId);
        sale.setPayments(payments);
        Map<Integer, BigDecimal> paidByNumber = new HashMap<>();
        BigDecimal totalPaid = BigDecimal.ZERO;
        for (Payment payment : payments) {
            BigDecimal value = money(payment.getAmount());
            totalPaid = totalPaid.add(value);
            BigDecimal current = paidByNumber.get(payment.getInstallmentNumber());
            paidByNumber.put(payment.getInstallmentNumber(), current == null ? value : current.add(value));
        }

        List<Installment> schedule = new ArrayList<>();
        BigDecimal initial = money(sale.getInitialPayment());
        if (initial.signum() > 0) {
            schedule.add(installment(0, sale.getSoldAt(), initial, paidByNumber.get(0)));
        }

        if (!sale.isCash()) {
            int count = Math.max(1, sale.getInstallments());
            BigDecimal financed = money(sale.getTotal()).subtract(initial);
            if (financed.signum() < 0) {
                financed = BigDecimal.ZERO;
            }
            BigDecimal perInstallment = money(sale.getInstallmentAmount());
            BigDecimal previous = perInstallment.multiply(BigDecimal.valueOf(count - 1L));
            for (int number = 1; number <= count; number++) {
                BigDecimal amount = number == count ? money(financed.subtract(previous)) : perInstallment;
                schedule.add(installment(number, dueAt(sale.getSoldAt(), sale.getFrequency(), number), amount,
                        paidByNumber.get(number)));
            }
        }

        sale.setSchedule(schedule);
        sale.setPaid(money(totalPaid));
    }

    private Installment installment(int number, long dueAt, BigDecimal amountValue, BigDecimal paidValue) {
        BigDecimal amount = money(amountValue);
        BigDecimal paid = money(paidValue);
        if (paid.compareTo(amount) > 0) {
            paid = amount;
        }
        BigDecimal balance = amount.subtract(paid);
        if (balance.signum() < 0) {
            balance = BigDecimal.ZERO;
        }
        Installment installment = new Installment();
        installment.setNumber(number);
        installment.setDueAt(dueAt);
        installment.setAmount(amount);
        installment.setPaid(paid);
        installment.setBalance(balance);
        if (balance.signum() <= 0) {
            installment.setStatus("paid");
        } else if (paid.signum() > 0) {
            installment.setStatus("partial");
        } else if (dueAt < System.currentTimeMillis()) {
            installment.setStatus("overdue");
        } else {
            installment.setStatus("pending");
        }
        return installment;
    }

    /** The due date of installment N: weekly, every 15 days (biweekly) or calendar months. */
    private static long dueAt(long soldAt, String frequency, int number) {
        ZoneId zone = ZoneId.systemDefault();
        LocalDate date = Instant.ofEpochMilli(soldAt).atZone(zone).toLocalDate();
        String value = frequency == null ? FREQUENCY_MONTHLY : frequency;
        if (FREQUENCY_WEEKLY.equals(value)) {
            date = date.plusWeeks(number);
        } else if (FREQUENCY_BIWEEKLY.equals(value)) {
            date = date.plusDays(15L * number);
        } else {
            date = date.plusMonths(number);
        }
        return date.atStartOfDay(zone).toInstant().toEpochMilli();
    }

    // ---------------------------------------------------------- sale documents

    @Transactional
    public void uploadSaleDocument(int saleId, SaleDocumentRequest request, Integer requestedStore) {
        if (request == null || trimmed(request.getDocument()) == null) {
            throw new IllegalArgumentException("Falta el documento de venta");
        }
        int customerId = customerId();
        int storeId = resolveStoreId(requestedStore, customerId);
        Sale sale = mapper.getSale(saleId, customerId, storeId);
        if (sale == null) {
            throw new IllegalArgumentException("La venta no existe");
        }
        Photo file = parseStoredFile(request.getDocument(), "el documento de venta", MAX_DOCUMENT_BYTES, true);
        if (file == null) {
            throw new IllegalArgumentException("Falta el documento de venta");
        }
        String fileName = trimmed(request.getFileName());
        if (fileName != null && fileName.length() > 200) {
            fileName = fileName.substring(0, 200);
        }
        mapper.upsertSaleDocument(saleId, customerId, storeId, sale.getClientId(), file.contentType,
                file.data, fileName, System.currentTimeMillis());
    }

    public ClientPhoto getSaleDocument(int saleId, Integer requestedStore) {
        int customerId = customerId();
        int storeId = resolveStoreId(requestedStore, customerId);
        if (mapper.getSale(saleId, customerId, storeId) == null) {
            return null;
        }
        return mapper.getSaleDocument(saleId, customerId, storeId);
    }

    public ClientPhoto getSaleReferencePhoto(int saleId, int position, Integer requestedStore) {
        int customerId = customerId();
        int storeId = resolveStoreId(requestedStore, customerId);
        if (mapper.getSale(saleId, customerId, storeId) == null) {
            return null;
        }
        return mapper.getSaleReferencePhoto(saleId, position, customerId, storeId);
    }

    // ---------------------------------------------------------- payment automation

    /**
     * Background job: the day before an unpaid installment is due, sends a reminder alert to the sold phone and rings
     * it; from the day after the due date, if the installment is still unpaid, puts the phone into the Custom Kiosk
     * pinned to the MDMesh agent. Each action is recorded so it is sent once per installment.
     */
    public void runPaymentAutomation() {
        long now = System.currentTimeMillis();
        List<Sale> sales = mapper.listSalesForAutomation();
        if (sales == null || sales.isEmpty()) {
            return;
        }
        for (Sale sale : sales) {
            try {
                if (sale.isCash()) {
                    continue;
                }
                int customerId = sale.getCustomerId();
                int storeId = sale.getStoreId();
                if (pluginStatusCache.isPluginDisabled("tienda", customerId)) {
                    continue;
                }
                String imei = trimmed(sale.getUnitImei());
                if (imei == null) {
                    continue;
                }
                String deviceNumber = mapper.findDeviceNumberByImei(customerId, imei);
                if (deviceNumber == null) {
                    continue;
                }
                buildSchedule(sale, customerId, storeId);
                Store store = mapper.getStore(storeId, customerId);
                for (Installment installment : sale.getSchedule()) {
                    BigDecimal balance = installment.getBalance();
                    if (balance == null || balance.signum() <= 0) {
                        continue;
                    }
                    long dueAt = installment.getDueAt();
                    if (now >= reminderStart(dueAt) && now < dueAt) {
                        sendPaymentReminder(sale, installment, deviceNumber, store, now);
                    } else if (now >= dueAt + DAY_MILLIS) {
                        blockOverdueInstallment(sale, installment, deviceNumber, store, now);
                    }
                }
            } catch (Exception e) {
                logger.error("Payment automation failed for sale {}", sale == null ? null : sale.getId(), e);
            }
        }
    }

    private void sendPaymentReminder(Sale sale, Installment installment, String deviceNumber, Store store,
                                     long now) {
        int number = installment.getNumber();
        if (mapper.findPaymentActionCommandId(sale.getId(), number, "reminder") != null) {
            return;
        }
        String company = companyName(store);
        String dueDate = Instant.ofEpochMilli(installment.getDueAt())
                .atZone(ZoneId.systemDefault()).toLocalDate().format(DUE_DATE_FORMAT);
        String label = number == 0 ? "pago inicial" : "cuota " + number;
        String body = company + ": tu " + label + " de " + sale.getProductName() + " vence el " + dueDate
                + " por " + formatMoney(installment.getBalance())
                + ". Paga a tiempo para evitar el bloqueo del dispositivo.";
        Map<String, Object> alert = new LinkedHashMap<>();
        alert.put("title", "Recordatorio de pago");
        alert.put("body", body);
        String alertPayload;
        try {
            alertPayload = MAPPER.writeValueAsString(alert);
        } catch (Exception e) {
            logger.warn("Could not build payment reminder for sale {}", sale.getId(), e);
            return;
        }
        int alertCommandId = queueCommand(deviceNumber, "device.alert", alertPayload, "device.alert", now);
        if (alertCommandId <= 0) {
            return;
        }
        queueCommand(deviceNumber, "device.ring", "{\"durationMs\":15000}", "device.ring", now);
        mapper.insertPaymentAction(sale.getCustomerId(), sale.getStoreId(), sale.getId(), number, "reminder",
                deviceNumber, alertCommandId, now);
    }

    private void blockOverdueInstallment(Sale sale, Installment installment, String deviceNumber, Store store,
                                         long now) {
        int number = installment.getNumber();
        Integer existingCommandId = mapper.findPaymentActionCommandId(sale.getId(), number, "blocked");
        if (existingCommandId != null) {
            String status = mapper.getAgentCommandStatus(existingCommandId);
            // Pending/delivered/done: the block is on its way or already applied. Expired/failed/missing: try again.
            if (status != null && !"expired".equals(status) && !"failed".equals(status)
                    && !"unsupported".equals(status)) {
                return;
            }
        }
        String payload;
        try {
            payload = lockKioskPayload(agentPackageFor(deviceNumber));
        } catch (Exception e) {
            logger.warn("Could not build lock kiosk payload for sale {}", sale.getId(), e);
            return;
        }
        int commandId = queueCommand(deviceNumber, "kiosk.enter", payload, null, now);
        if (commandId <= 0) {
            return;
        }
        if (existingCommandId == null) {
            mapper.insertPaymentAction(sale.getCustomerId(), sale.getStoreId(), sale.getId(), number, "blocked",
                    deviceNumber, commandId, now);
        } else {
            mapper.updatePaymentAction(sale.getId(), number, "blocked", deviceNumber, commandId, now);
        }
        logger.info("Blocked device {} for unpaid sale {} installment {}", deviceNumber, sale.getId(), number);
    }

    /** 9:00 local time the day before the due date, so the reminder doesn't ring in the middle of the night. */
    private static long reminderStart(long dueAt) {
        ZoneId zone = ZoneId.systemDefault();
        LocalDate dueDate = Instant.ofEpochMilli(dueAt).atZone(zone).toLocalDate();
        return dueDate.minusDays(1).atTime(9, 0).atZone(zone).toInstant().toEpochMilli();
    }

    /** The MDMesh agent package of the device: debug and release are both valid kiosk targets. */
    private String agentPackageFor(String deviceNumber) {
        String capabilities = agentCommandDAO.getDeviceCapabilities(deviceNumber);
        if (capabilities != null) {
            try {
                com.fasterxml.jackson.databind.JsonNode pkg = MAPPER.readTree(capabilities)
                        .path("agent").path("package");
                if (pkg.isTextual()) {
                    String value = pkg.asText().trim();
                    if ("com.mdmesh.agent".equals(value) || "com.mdmesh.agent.debug".equals(value)) {
                        return value;
                    }
                }
            } catch (Exception e) {
                logger.debug("Could not parse capabilities of device {}", deviceNumber, e);
            }
        }
        return "com.mdmesh.agent";
    }

    /**
     * A one-time Custom Kiosk pinned (single app) to the MDMesh agent itself, all system buttons locked and no
     * on-device exit (the console unblocks it with kiosk.exit).
     */
    private String lockKioskPayload(String agentPackage) throws Exception {
        Map<String, Object> features = new LinkedHashMap<>();
        features.put("home", false);
        features.put("recents", false);
        features.put("notifications", false);
        features.put("systemInfo", false);
        features.put("keyguard", false);
        features.put("lockButtons", true);
        features.put("lockVolume", true);
        Map<String, Object> theme = new LinkedHashMap<>();
        theme.put("backgroundColor", "#FFFFFF");
        theme.put("textColor", "#0B3D91");
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("mode", "single");
        payload.put("pinPackage", agentPackage);
        payload.put("allowedPackages", Collections.singletonList(agentPackage));
        payload.put("exitMode", "remote");
        payload.put("features", features);
        payload.put("theme", theme);
        return MAPPER.writeValueAsString(payload);
    }

    private int queueCommand(String deviceNumber, String type, String payload, String capability, long now) {
        try {
            AgentCommand command = new AgentCommand();
            command.setDeviceNumber(deviceNumber);
            command.setType(type);
            command.setPayload(payload);
            command.setRequiresCapability(capability);
            command.setStatus("pending");
            command.setCreatedAt(now);
            agentCommandDAO.insert(command);
            return command.getId() == null ? 0 : command.getId();
        } catch (Exception e) {
            logger.warn("Could not queue {} for device {}: {}", type, deviceNumber, e.getMessage());
            return 0;
        }
    }

    private static String companyName(Store store) {
        String name = store == null ? null : trimmed(store.getKioskName());
        return name == null ? "Celluclock" : name;
    }

    private static String nullToEmpty(String value) {
        String clean = trimmed(value);
        return clean == null ? "" : clean;
    }

    private static String formatMoney(BigDecimal value) {
        DecimalFormatSymbols symbols = new DecimalFormatSymbols(new Locale("es", "CO"));
        DecimalFormat format = new DecimalFormat("#,##0.##", symbols);
        return "$ " + format.format(money(value));
    }

    private static BigDecimal money(BigDecimal value) {
        return value == null ? BigDecimal.ZERO : value.setScale(2, RoundingMode.HALF_UP);
    }

    // --------------------------------------------------------------- internals

    private Client resolveSaleClient(SaleRequest request, int customerId, int storeId) {
        if (request.getClientId() != null) {
            Client existing = mapper.getClient(request.getClientId(), customerId, storeId);
            if (existing == null) {
                throw new IllegalArgumentException("El cliente no existe");
            }
            return existing;
        }

        Client input = request.getClient();
        if (input == null) {
            throw new IllegalArgumentException("Falta el cliente de la venta");
        }
        normalizeClient(input, false);
        Client existing = mapper.findClientByDocument(customerId, storeId, input.getDocumentNumber());
        if (existing == null) {
            if (trimmed(input.getPhoto()) == null) {
                throw new IllegalArgumentException("La foto del cliente es obligatoria");
            }
            if (trimmed(input.getDocumentPhoto()) == null) {
                throw new IllegalArgumentException("La foto frontal del documento de identidad es obligatoria");
            }
            if (trimmed(input.getDocumentBackPhoto()) == null) {
                throw new IllegalArgumentException("La foto trasera del documento de identidad es obligatoria");
            }
            if (trimmed(input.getRifPhoto()) == null) {
                throw new IllegalArgumentException("La copia del RIF del cliente es obligatoria");
            }
            input.setCustomerId(customerId);
            input.setStoreId(storeId);
            input.setCreatedAt(System.currentTimeMillis());
            input.setUpdatedAt(input.getCreatedAt());
            mapper.insertClient(input);
            savePhotos(input);
            return mapper.getClient(input.getId(), customerId, storeId);
        }

        // A returning client: keep the row, refresh the data and any photos sent with this sale.
        existing.setFullName(input.getFullName());
        existing.setDocumentNumber(input.getDocumentNumber());
        existing.setAddress(input.getAddress());
        existing.setEmail(input.getEmail());
        existing.setCustomerId(customerId);
        existing.setStoreId(storeId);
        existing.setUpdatedAt(System.currentTimeMillis());
        mapper.updateClient(existing);
        savePhotos(input, existing.getId());
        return mapper.getClient(existing.getId(), customerId, storeId);
    }

    private void savePhotos(Client client) {
        savePhotos(client, client.getId());
    }

    private void savePhotos(Client client, int clientId) {
        long now = System.currentTimeMillis();
        Photo photo = parsePhoto(client.getPhoto(), "la foto del cliente");
        if (photo != null) {
            mapper.upsertClientPhoto(clientId, "client", photo.contentType, photo.data, now);
        }
        Photo document = parsePhoto(client.getDocumentPhoto(), "la foto frontal del documento");
        if (document != null) {
            mapper.upsertClientPhoto(clientId, "document", document.contentType, document.data, now);
        }
        Photo documentBack = parsePhoto(client.getDocumentBackPhoto(), "la foto trasera del documento");
        if (documentBack != null) {
            mapper.upsertClientPhoto(clientId, "document_back", documentBack.contentType, documentBack.data, now);
        }
        Photo rif = parsePhoto(client.getRifPhoto(), "la copia del RIF");
        if (rif != null) {
            mapper.upsertClientPhoto(clientId, "rif", rif.contentType, rif.data, now);
        }
    }

    private void normalizeClient(Client client, boolean requirePhotos) {
        if (client == null) {
            throw new IllegalArgumentException("Faltan los datos del cliente");
        }
        String fullName = trimmed(client.getFullName());
        if (fullName == null) {
            throw new IllegalArgumentException("El nombre completo del cliente es obligatorio");
        }
        if (fullName.length() > 200) {
            throw new IllegalArgumentException("El nombre del cliente es demasiado largo");
        }
        String document = trimmed(client.getDocumentNumber());
        if (document == null) {
            throw new IllegalArgumentException("El documento de identidad es obligatorio");
        }
        if (document.length() > 80) {
            throw new IllegalArgumentException("El documento de identidad es demasiado largo");
        }
        String address = trimmed(client.getAddress());
        if (address == null) {
            throw new IllegalArgumentException("La dirección de vivienda es obligatoria");
        }
        if (address.length() > 500) {
            throw new IllegalArgumentException("La dirección es demasiado larga");
        }
        String email = trimmed(client.getEmail());
        if (email != null && email.length() > 200) {
            throw new IllegalArgumentException("El correo electrónico es demasiado largo");
        }
        if (email != null && !email.contains("@")) {
            throw new IllegalArgumentException("El correo electrónico no es válido");
        }
        client.setFullName(fullName);
        client.setDocumentNumber(document);
        client.setAddress(address);
        client.setEmail(email);

        if (requirePhotos) {
            if (trimmed(client.getPhoto()) == null) {
                throw new IllegalArgumentException("La foto del cliente es obligatoria");
            }
            if (trimmed(client.getDocumentPhoto()) == null) {
                throw new IllegalArgumentException("La foto frontal del documento de identidad es obligatoria");
            }
            if (trimmed(client.getDocumentBackPhoto()) == null) {
                throw new IllegalArgumentException("La foto trasera del documento de identidad es obligatoria");
            }
            if (trimmed(client.getRifPhoto()) == null) {
                throw new IllegalArgumentException("La copia del RIF es obligatoria");
            }
        }
    }

    private void normalize(Product product) {
        if (trimmed(product.getName()) == null) {
            throw new IllegalArgumentException("El nombre del celular es obligatorio");
        }
        product.setName(product.getName().trim());
        if (product.getBrand() != null) {
            product.setBrand(product.getBrand().trim());
        }
        if (product.getStorage() != null) {
            product.setStorage(product.getStorage().trim());
            if (product.getStorage().isEmpty()) {
                product.setStorage(null);
            } else if (product.getStorage().length() > 60) {
                throw new IllegalArgumentException("El almacenamiento es demasiado largo");
            }
        }
        if (product.getImei() != null) {
            String imei = product.getImei().trim();
            product.setImei(imei.isEmpty() ? null : imei);
        }
        if (product.getQuantity() < 0) {
            product.setQuantity(0);
        }
        if (product.getPurchasePrice() == null) {
            product.setPurchasePrice(BigDecimal.ZERO);
        }
        if (product.getSalePrice() == null) {
            product.setSalePrice(BigDecimal.ZERO);
        }
        if (product.getInitialPayment() == null) {
            product.setInitialPayment(BigDecimal.ZERO);
        }
        product.setInitialPayment(money(product.getInitialPayment()));
        if (product.getInitialPayment().signum() < 0) {
            throw new IllegalArgumentException("El pago inicial no puede ser negativo");
        }
        product.setFrequency(normalizeFrequency(product.getFrequency()));
        product.setInstallments(planInstallments(product.getFrequency()));
    }

    private String normalizeFrequency(String frequency) {
        if (frequency == null) {
            return FREQUENCY_MONTHLY;
        }
        String normalized = frequency.trim().toLowerCase(Locale.ROOT);
        return FREQUENCIES.contains(normalized) ? normalized : FREQUENCY_MONTHLY;
    }

    /** Fixed installment plans per frequency, always separate from the initial payment. */
    private static int planInstallments(String frequency) {
        if (FREQUENCY_WEEKLY.equals(frequency)) {
            return 18;
        }
        if (FREQUENCY_BIWEEKLY.equals(frequency)) {
            return 9;
        }
        return 5;
    }

    private String normalizePhotoKind(String kind) {
        if ("client".equals(kind) || "document".equals(kind) || "document_back".equals(kind)
                || "rif".equals(kind)) {
            return kind;
        }
        throw new IllegalArgumentException("Tipo de foto inválido");
    }

    private Photo parsePhoto(String dataUrl, String label) {
        return parseStoredFile(dataUrl, label, MAX_PHOTO_BYTES, false);
    }

    private Photo parseStoredFile(String dataUrl, String label, int maxBytes, boolean allowPdf) {
        String value = trimmed(dataUrl);
        if (value == null) {
            return null;
        }
        if (!value.startsWith("data:") || value.indexOf(',') < 0) {
            throw new IllegalArgumentException("El formato de " + label + " no es válido");
        }
        int comma = value.indexOf(',');
        String header = value.substring(5, comma);
        if (!header.toLowerCase(Locale.ROOT).contains(";base64")) {
            throw new IllegalArgumentException("El formato de " + label + " no es válido");
        }
        int semicolon = header.indexOf(';');
        if (semicolon < 0) {
            throw new IllegalArgumentException("El formato de " + label + " no es válido");
        }
        String mime = header.substring(0, semicolon).trim().toLowerCase(Locale.ROOT);
        if ("image/jpg".equals(mime)) {
            mime = "image/jpeg";
        }
        boolean image = "image/jpeg".equals(mime) || "image/png".equals(mime) || "image/webp".equals(mime);
        boolean pdf = allowPdf && "application/pdf".equals(mime);
        if (!image && !pdf) {
            throw new IllegalArgumentException(allowPdf
                    ? "Solo se aceptan documentos PDF o imágenes JPG, PNG o WebP"
                    : "Solo se aceptan imágenes JPG, PNG o WebP");
        }
        String payload = value.substring(comma + 1).replaceAll("\\s", "");
        byte[] bytes;
        try {
            bytes = Base64.getDecoder().decode(payload);
        } catch (IllegalArgumentException e) {
            throw new IllegalArgumentException("El contenido de " + label + " no es válido");
        }
        if (bytes.length == 0) {
            throw new IllegalArgumentException("El contenido de " + label + " está vacío");
        }
        if (bytes.length > maxBytes) {
            throw new IllegalArgumentException("El archivo " + label + " supera el tamaño permitido");
        }
        return new Photo(mime, Base64.getEncoder().encodeToString(bytes));
    }

    private int resolveStoreId(Integer requested, int customerId) {
        List<Store> allowed = listStores();
        if (requested != null) {
            for (Store store : allowed) {
                if (store.getId() == requested) {
                    return store.getId();
                }
            }
            throw new IllegalArgumentException("La tienda no existe o no tienes acceso a ella");
        }
        if (allowed.isEmpty()) {
            throw new IllegalArgumentException(
                    "No tienes tiendas asignadas. Pide al super administrador que te asigne una tienda");
        }
        if (allowed.size() == 1) {
            return allowed.get(0).getId();
        }
        throw new IllegalArgumentException("Selecciona una tienda");
    }

    private void requireStoreSuperAdmin() {
        if (!isStoreSuperAdmin()) {
            throw new IllegalArgumentException("Solo el super administrador puede gestionar las tiendas");
        }
    }

    /** The down payment can only be defined or changed by an admin or a super-admin, never by a seller. */
    private boolean canEditInitial() {
        SecurityContext context = SecurityContext.get();
        return context != null && (context.isSuperAdmin() || context.hasPermission(PERMISSION_INITIAL));
    }

    private int customerId() {
        SecurityContext context = SecurityContext.get();
        if (context == null) {
            throw new IllegalStateException("No hay contexto de seguridad");
        }
        return context.getCurrentCustomerId()
                .orElseThrow(() -> new IllegalStateException("No hay cliente en el contexto de seguridad"));
    }

    private int userId() {
        SecurityContext context = SecurityContext.get();
        if (context == null) {
            throw new IllegalStateException("No hay contexto de seguridad");
        }
        return context.getCurrentUser()
                .map(user -> user.getId())
                .orElseThrow(() -> new IllegalStateException("No hay usuario en el contexto de seguridad"));
    }

    private static String trimmed(String value) {
        if (value == null) {
            return null;
        }
        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }

    private static final class Photo {
        private final String contentType;
        private final String data;

        private Photo(String contentType, String data) {
            this.contentType = contentType;
            this.data = data;
        }
    }
}
