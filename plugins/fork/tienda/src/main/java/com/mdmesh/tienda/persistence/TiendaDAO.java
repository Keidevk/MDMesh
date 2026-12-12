package com.mdmesh.tienda.persistence;

import com.google.inject.Inject;
import com.google.inject.Singleton;
import com.hmdm.security.SecurityContext;
import com.mdmesh.tienda.persistence.domain.Client;
import com.mdmesh.tienda.persistence.domain.ClientHistory;
import com.mdmesh.tienda.persistence.domain.ClientPhoto;
import com.mdmesh.tienda.persistence.domain.Installment;
import com.mdmesh.tienda.persistence.domain.Payment;
import com.mdmesh.tienda.persistence.domain.PeriodStats;
import com.mdmesh.tienda.persistence.domain.PhotoSession;
import com.mdmesh.tienda.persistence.domain.Product;
import com.mdmesh.tienda.persistence.domain.Sale;
import com.mdmesh.tienda.persistence.domain.Store;
import com.mdmesh.tienda.persistence.mapper.TiendaMapper;
import com.mdmesh.tienda.rest.json.SaleRequest;
import com.mdmesh.tienda.rest.json.StoreRequest;
import org.mybatis.guice.transactional.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.security.SecureRandom;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Base64;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Business logic for shops, stock, clients and sales. The customer is always taken from the security context, never
 * from the request body, and a requested store is validated against the customer before any data is read or written.
 */
@Singleton
public class TiendaDAO {

    private static final long DAY_MILLIS = 24L * 60L * 60L * 1000L;
    private static final int MAX_SALES_PAGE = 500;
    private static final int MAX_INSTALLMENTS = 120;
    private static final int MAX_PHOTO_BYTES = 5 * 1024 * 1024;
    private static final long PHOTO_SESSION_TTL = 30L * 60L * 1000L;
    private static final int PHOTO_SESSION_TOKEN_BYTES = 32;
    private static final SecureRandom RANDOM = new SecureRandom();

    public static final String FREQUENCY_WEEKLY = "weekly";
    public static final String FREQUENCY_BIWEEKLY = "biweekly";
    public static final String FREQUENCY_MONTHLY = "monthly";

    private static final Set<String> FREQUENCIES = new HashSet<>(
            Arrays.asList(FREQUENCY_WEEKLY, FREQUENCY_BIWEEKLY, FREQUENCY_MONTHLY));

    private final TiendaMapper mapper;

    @Inject
    public TiendaDAO(TiendaMapper mapper) {
        this.mapper = mapper;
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
        store.setName(name);
        store.setAddress(trimmed(request.getAddress()));
        store.setPhone(trimmed(request.getPhone()));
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
        store.setName(name);
        store.setAddress(trimmed(request.getAddress()));
        store.setPhone(trimmed(request.getPhone()));
        if (mapper.updateStore(store) == 0) {
            throw new IllegalArgumentException("La tienda no existe");
        }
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
        return mapper.listProducts(customerId, resolveStoreId(requestedStore, customerId));
    }

    public Product getProduct(int id, Integer requestedStore) {
        int customerId = customerId();
        return mapper.getProduct(id, customerId, resolveStoreId(requestedStore, customerId));
    }

    @Transactional
    public Product addProduct(Product product, Integer requestedStore) {
        if (product == null) {
            throw new IllegalArgumentException("Faltan los datos del celular");
        }
        int customerId = customerId();
        int storeId = resolveStoreId(requestedStore, customerId);
        normalize(product);
        product.setCustomerId(customerId);
        product.setStoreId(storeId);
        if (product.getCreatedAt() <= 0) {
            product.setCreatedAt(System.currentTimeMillis());
        }
        mapper.insertProduct(product);
        return product;
    }

    @Transactional
    public void updateProduct(Product product, Integer requestedStore) {
        if (product == null || product.getId() == null) {
            throw new IllegalArgumentException("Falta el producto a actualizar");
        }
        int customerId = customerId();
        int storeId = resolveStoreId(requestedStore, customerId);
        normalize(product);
        product.setCustomerId(customerId);
        product.setStoreId(storeId);
        if (mapper.updateProduct(product) == 0) {
            throw new IllegalArgumentException("El producto no existe");
        }
    }

    @Transactional
    public void deleteProduct(int id, Integer requestedStore) {
        int customerId = customerId();
        mapper.deleteProduct(id, customerId, resolveStoreId(requestedStore, customerId));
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
        long now = System.currentTimeMillis();
        mapper.deleteExpiredPhotoSessions(now);

        PhotoSession session = new PhotoSession();
        session.setToken(newPhotoSessionToken());
        session.setCustomerId(customerId());
        session.setUserId(userId());
        session.setCreatedAt(now);
        session.setExpiresAt(now + PHOTO_SESSION_TTL);
        mapper.insertPhotoSession(session);
        return session;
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
        int customerId = customerId();
        int capped = limit <= 0 ? 50 : Math.min(limit, MAX_SALES_PAGE);
        return mapper.listSales(customerId, resolveStoreId(requestedStore, customerId), capped);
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

        int quantity = request.getQuantity() <= 0 ? 1 : request.getQuantity();
        if (mapper.decrementStock(product.getId(), customerId, storeId, quantity) == 0) {
            throw new IllegalArgumentException("No hay stock suficiente para esa cantidad");
        }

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
        BigDecimal units = BigDecimal.valueOf(quantity);
        BigDecimal total = unitSale.multiply(units);

        int installments = request.getInstallments() == null ? product.getInstallments()
                : request.getInstallments();
        installments = Math.max(1, Math.min(installments, MAX_INSTALLMENTS));
        long soldAt = request.getSoldAt() == null || request.getSoldAt() <= 0
                ? System.currentTimeMillis()
                : request.getSoldAt();

        BigDecimal initialPayment = money(request.getInitialPayment());
        if (initialPayment.signum() < 0) {
            throw new IllegalArgumentException("El pago inicial no puede ser negativo");
        }
        if (initialPayment.compareTo(total) > 0) {
            throw new IllegalArgumentException("El pago inicial no puede superar el total de la venta");
        }
        BigDecimal financed = total.subtract(initialPayment);
        BigDecimal installmentAmount = financed.divide(BigDecimal.valueOf(installments), 2, RoundingMode.HALF_UP);

        Sale sale = new Sale();
        sale.setCustomerId(customerId);
        sale.setStoreId(storeId);
        sale.setProductId(product.getId());
        sale.setProductName(product.getName());
        sale.setQuantity(quantity);
        sale.setUnitSalePrice(unitSale);
        sale.setUnitPurchasePrice(unitPurchase);
        sale.setTotal(total);
        sale.setProfit(unitSale.subtract(unitPurchase).multiply(units));
        sale.setClientId(client == null ? null : client.getId());
        sale.setClientName(client == null ? null : client.getFullName());
        sale.setDocumentNumber(client == null ? null : client.getDocumentNumber());
        sale.setInstallments(installments);
        sale.setFrequency(normalizeFrequency(
                request.getFrequency() == null ? product.getFrequency() : request.getFrequency()));
        sale.setInstallmentAmount(installmentAmount);
        sale.setInitialPayment(initialPayment);
        sale.setSoldAt(soldAt);

        mapper.insertSale(sale);

        if (Boolean.TRUE.equals(request.getInitialPaid()) && initialPayment.signum() > 0) {
            String reference = trimmed(request.getInitialPaymentReference());
            if (reference == null) {
                throw new IllegalArgumentException("El número de referencia del pago inicial es obligatorio");
            }
            Payment payment = new Payment();
            payment.setCustomerId(customerId);
            payment.setStoreId(storeId);
            payment.setSaleId(sale.getId());
            payment.setInstallmentNumber(0);
            payment.setAmount(initialPayment);
            payment.setReference(reference);
            payment.setPaidAt(request.getInitialPaidAt() == null || request.getInitialPaidAt() <= 0
                    ? soldAt
                    : request.getInitialPaidAt());
            mapper.insertPayment(payment);
        }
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
        payment.setPaidAt(paidAt == null || paidAt <= 0 ? System.currentTimeMillis() : paidAt);
        mapper.insertPayment(payment);
        return mapper.getSale(saleId, customerId, storeId);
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
        client.setFullName(fullName);
        client.setDocumentNumber(document);
        client.setAddress(address);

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
        if (product.getImei() != null) {
            product.setImei(product.getImei().trim());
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
        if (product.getInstallments() < 1) {
            product.setInstallments(1);
        }
        if (product.getInstallments() > MAX_INSTALLMENTS) {
            product.setInstallments(MAX_INSTALLMENTS);
        }
        product.setFrequency(normalizeFrequency(product.getFrequency()));
    }

    private String normalizeFrequency(String frequency) {
        if (frequency == null) {
            return FREQUENCY_MONTHLY;
        }
        String normalized = frequency.trim().toLowerCase();
        return FREQUENCIES.contains(normalized) ? normalized : FREQUENCY_MONTHLY;
    }

    private String normalizePhotoKind(String kind) {
        if ("client".equals(kind) || "document".equals(kind) || "document_back".equals(kind)) {
            return kind;
        }
        throw new IllegalArgumentException("Tipo de foto inválido");
    }

    private Photo parsePhoto(String dataUrl, String label) {
        String value = trimmed(dataUrl);
        if (value == null) {
            return null;
        }
        if (!value.startsWith("data:") || value.indexOf(',') < 0) {
            throw new IllegalArgumentException("El formato de " + label + " no es válido");
        }
        int comma = value.indexOf(',');
        String header = value.substring(5, comma);
        if (!header.toLowerCase().contains(";base64")) {
            throw new IllegalArgumentException("El formato de " + label + " no es válido");
        }
        String mime = header.substring(0, header.indexOf(';')).trim().toLowerCase();
        if ("image/jpg".equals(mime)) {
            mime = "image/jpeg";
        }
        if (!"image/jpeg".equals(mime) && !"image/png".equals(mime) && !"image/webp".equals(mime)) {
            throw new IllegalArgumentException("Solo se aceptan imágenes JPG, PNG o WebP");
        }
        String payload = value.substring(comma + 1).replaceAll("\\s", "");
        byte[] bytes;
        try {
            bytes = Base64.getDecoder().decode(payload);
        } catch (IllegalArgumentException e) {
            throw new IllegalArgumentException("El contenido de " + label + " no es válido");
        }
        if (bytes.length == 0) {
            throw new IllegalArgumentException("La imagen " + label + " está vacía");
        }
        if (bytes.length > MAX_PHOTO_BYTES) {
            throw new IllegalArgumentException("La imagen " + label + " supera los 5 MB");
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
