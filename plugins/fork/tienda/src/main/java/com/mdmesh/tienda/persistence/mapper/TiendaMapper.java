package com.mdmesh.tienda.persistence.mapper;

import com.mdmesh.tienda.persistence.domain.Client;
import com.mdmesh.tienda.persistence.domain.ClientPhoto;
import com.mdmesh.tienda.persistence.domain.Payment;
import com.mdmesh.tienda.persistence.domain.PeriodStats;
import com.mdmesh.tienda.persistence.domain.PhotoSession;
import com.mdmesh.tienda.persistence.domain.Product;
import com.mdmesh.tienda.persistence.domain.ProductUnit;
import com.mdmesh.tienda.persistence.domain.Sale;
import com.mdmesh.tienda.persistence.domain.SaleReference;
import com.mdmesh.tienda.persistence.domain.Store;
import org.apache.ibatis.annotations.Delete;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Options;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

import java.util.List;

/**
 * MyBatis statements for the plugin's tables. Every statement is scoped by customerId (and by storeId where the data
 * belongs to a shop) so tenants and shops never see each other's data.
 */
public interface TiendaMapper {

    // ---------------------------------------------------------------- stores

    String STORE_COLUMNS = "id, customerId, name, address, phone, paymentBank, paymentPhone, paymentId, paymentHolder, kioskName, kioskPhone, createdAt";

    @Select("SELECT " + STORE_COLUMNS + " FROM plugin_tienda_stores WHERE customerId = #{customerId} ORDER BY lower(name)")
    List<Store> listStoreRows(@Param("customerId") int customerId);

    @Select("SELECT s.id, s.customerId, s.name, s.address, s.phone, s.paymentBank, s.paymentPhone, s.paymentId, " +
            "s.paymentHolder, s.kioskName, s.kioskPhone, s.createdAt, " +
            "(SELECT COUNT(*) FROM plugin_tienda_clients c WHERE c.storeId = s.id) AS \"clientsCount\", " +
            "(SELECT COUNT(*) FROM plugin_tienda_products p WHERE p.storeId = s.id) AS \"productsCount\", " +
            "(SELECT COALESCE(SUM(p.quantity), 0) FROM plugin_tienda_products p WHERE p.storeId = s.id) AS \"unitsInStock\", " +
            "(SELECT COUNT(*) FROM plugin_tienda_sales x WHERE x.storeId = s.id) AS \"salesCount\", " +
            "(SELECT COALESCE(SUM(x.total), 0) FROM plugin_tienda_sales x WHERE x.storeId = s.id) AS \"revenue\", " +
            "(SELECT COALESCE(SUM(x.profit), 0) FROM plugin_tienda_sales x WHERE x.storeId = s.id) AS \"profit\" " +
            "FROM plugin_tienda_stores s WHERE s.customerId = #{customerId} ORDER BY lower(s.name)")
    List<Store> listStores(@Param("customerId") int customerId);

    @Select("SELECT " + STORE_COLUMNS + " FROM plugin_tienda_stores WHERE id = #{id} AND customerId = #{customerId}")
    Store getStore(@Param("id") int id, @Param("customerId") int customerId);

    @Select("SELECT " + STORE_COLUMNS + " FROM plugin_tienda_stores WHERE customerId = #{customerId} ORDER BY id LIMIT 1")
    Store getFirstStore(@Param("customerId") int customerId);

    @Select("SELECT COUNT(*) FROM plugin_tienda_stores WHERE customerId = #{customerId}")
    long countStores(@Param("customerId") int customerId);

    @Select("SELECT COUNT(*) FROM plugin_tienda_stores " +
            "WHERE customerId = #{customerId} AND lower(name) = lower(#{name}) " +
            "AND id <> COALESCE(#{exceptId}, -1)")
    long countStoreName(@Param("customerId") int customerId, @Param("name") String name,
                        @Param("exceptId") Integer exceptId);

    @Insert("INSERT INTO plugin_tienda_stores (customerId, name, address, phone, paymentBank, paymentPhone, paymentId, " +
            "paymentHolder, kioskName, kioskPhone, createdAt) " +
            "VALUES (#{customerId}, #{name}, #{address}, #{phone}, #{paymentBank}, #{paymentPhone}, #{paymentId}, " +
            "#{paymentHolder}, #{kioskName}, #{kioskPhone}, #{createdAt})")
    @Options(useGeneratedKeys = true, keyProperty = "id")
    void insertStore(Store store);

    @Update("UPDATE plugin_tienda_stores SET name = #{name}, address = #{address}, phone = #{phone}, " +
            "paymentBank = #{paymentBank}, paymentPhone = #{paymentPhone}, paymentId = #{paymentId}, " +
            "paymentHolder = #{paymentHolder}, kioskName = #{kioskName}, kioskPhone = #{kioskPhone} " +
            "WHERE id = #{id} AND customerId = #{customerId}")
    int updateStore(Store store);

    @Delete("DELETE FROM plugin_tienda_stores WHERE id = #{id} AND customerId = #{customerId}")
    int deleteStore(@Param("id") int id, @Param("customerId") int customerId);

    // -------------------------------------------------------- store administrators

    @Select("SELECT s.id, s.customerId, s.name, s.address, s.phone, s.paymentBank, s.paymentPhone, s.paymentId, " +
            "s.paymentHolder, s.kioskName, s.kioskPhone, s.createdAt " +
            "FROM plugin_tienda_stores s " +
            "WHERE s.customerId = #{customerId} AND EXISTS (" +
            "  SELECT 1 FROM plugin_tienda_store_admins a WHERE a.storeId = s.id AND a.userId = #{userId}" +
            ") ORDER BY lower(s.name)")
    List<Store> listStoresForUser(@Param("customerId") int customerId, @Param("userId") int userId);

    @Select("SELECT a.userId FROM plugin_tienda_store_admins a " +
            "JOIN plugin_tienda_stores s ON s.id = a.storeId " +
            "WHERE a.storeId = #{storeId} AND s.customerId = #{customerId} ORDER BY a.userId")
    List<Integer> listStoreAdminIds(@Param("storeId") int storeId, @Param("customerId") int customerId);

    @Delete("DELETE FROM plugin_tienda_store_admins WHERE storeId = #{storeId}")
    int deleteStoreAdmins(@Param("storeId") int storeId);

    @Insert("INSERT INTO plugin_tienda_store_admins (storeId, userId) VALUES (#{storeId}, #{userId}) " +
            "ON CONFLICT (storeId, userId) DO NOTHING")
    void insertStoreAdmin(@Param("storeId") int storeId, @Param("userId") int userId);

    @Select("SELECT COUNT(*) FROM users WHERE id = #{userId} AND customerId = #{customerId}")
    long countCustomerUser(@Param("customerId") int customerId, @Param("userId") int userId);

    // -------------------------------------------------------------- products

    String PRODUCT_COLUMNS = "id, customerId, storeId, name, brand, storage, imei, quantity, purchasePrice, salePrice, " +
            "initialPayment, forSale, installments, frequency, createdAt";

    @Select("SELECT " + PRODUCT_COLUMNS + " " +
            "FROM plugin_tienda_products WHERE customerId = #{customerId} AND storeId = #{storeId} " +
            "ORDER BY createdAt DESC")
    List<Product> listProducts(@Param("customerId") int customerId, @Param("storeId") int storeId);

    @Select("SELECT " + PRODUCT_COLUMNS + " " +
            "FROM plugin_tienda_products WHERE id = #{id} AND customerId = #{customerId} AND storeId = #{storeId}")
    Product getProduct(@Param("id") int id, @Param("customerId") int customerId, @Param("storeId") int storeId);

    @Insert("INSERT INTO plugin_tienda_products " +
            "(customerId, storeId, name, brand, storage, imei, quantity, purchasePrice, salePrice, initialPayment, " +
            "forSale, installments, frequency, createdAt) " +
            "VALUES (#{customerId}, #{storeId}, #{name}, #{brand}, #{storage}, #{imei}, #{quantity}, #{purchasePrice}, " +
            "#{salePrice}, #{initialPayment}, #{forSale}, #{installments}, #{frequency}, #{createdAt})")
    @Options(useGeneratedKeys = true, keyProperty = "id")
    void insertProduct(Product product);

    @Update("UPDATE plugin_tienda_products SET name = #{name}, brand = #{brand}, storage = #{storage}, imei = #{imei}, " +
            "quantity = #{quantity}, purchasePrice = #{purchasePrice}, salePrice = #{salePrice}, " +
            "initialPayment = #{initialPayment}, forSale = #{forSale}, installments = #{installments}, " +
            "frequency = #{frequency} " +
            "WHERE id = #{id} AND customerId = #{customerId} AND storeId = #{storeId}")
    int updateProduct(Product product);

    @Delete("DELETE FROM plugin_tienda_products " +
            "WHERE id = #{id} AND customerId = #{customerId} AND storeId = #{storeId}")
    int deleteProduct(@Param("id") int id, @Param("customerId") int customerId, @Param("storeId") int storeId);

    @Update("UPDATE plugin_tienda_products SET quantity = quantity - #{quantity} " +
            "WHERE id = #{id} AND customerId = #{customerId} AND storeId = #{storeId} AND quantity >= #{quantity}")
    int decrementStock(@Param("id") int id, @Param("customerId") int customerId, @Param("storeId") int storeId,
                       @Param("quantity") int quantity);

    @Update("UPDATE plugin_tienda_products SET quantity = quantity + #{quantity} " +
            "WHERE id = #{id} AND customerId = #{customerId} AND storeId = #{storeId}")
    int incrementStock(@Param("id") int id, @Param("customerId") int customerId, @Param("storeId") int storeId,
                       @Param("quantity") int quantity);

    // ----------------------------------------------------------- product units

    @Select("SELECT id, customerId, storeId, productId, imei, status, saleId, createdAt, soldAt, " +
            "(imeiPhotoData IS NOT NULL) AS \"hasImeiPhoto\" " +
            "FROM plugin_tienda_units WHERE productId = #{productId} AND customerId = #{customerId} " +
            "AND storeId = #{storeId} ORDER BY id")
    List<ProductUnit> listUnits(@Param("productId") int productId, @Param("customerId") int customerId,
                                @Param("storeId") int storeId);

    @Select("SELECT id, customerId, storeId, productId, imei, status, saleId, createdAt, soldAt, " +
            "(imeiPhotoData IS NOT NULL) AS \"hasImeiPhoto\" " +
            "FROM plugin_tienda_units WHERE id = #{id} AND customerId = #{customerId} AND storeId = #{storeId}")
    ProductUnit getUnit(@Param("id") int id, @Param("customerId") int customerId, @Param("storeId") int storeId);

    @Insert("INSERT INTO plugin_tienda_units " +
            "(customerId, storeId, productId, imei, imeiPhotoContentType, imeiPhotoData, status, createdAt) " +
            "VALUES (#{customerId}, #{storeId}, #{productId}, #{imei}, #{imeiPhotoContentType}, #{imeiPhotoData}, " +
            "#{status}, #{createdAt})")
    @Options(useGeneratedKeys = true, keyProperty = "id")
    void insertUnit(ProductUnit unit);

    @Update("UPDATE plugin_tienda_units SET status = 'sold', saleId = #{saleId}, soldAt = #{soldAt} " +
            "WHERE id = #{id} AND customerId = #{customerId} AND storeId = #{storeId} AND status = 'available'")
    int markUnitSold(@Param("id") int id, @Param("customerId") int customerId, @Param("storeId") int storeId,
                     @Param("saleId") int saleId, @Param("soldAt") long soldAt);

    @Delete("DELETE FROM plugin_tienda_units " +
            "WHERE id = #{id} AND customerId = #{customerId} AND storeId = #{storeId}")
    int deleteUnit(@Param("id") int id, @Param("customerId") int customerId, @Param("storeId") int storeId);

    /** A unit-managed product with no units left: empty stock and no representative IMEI. */
    @Update("UPDATE plugin_tienda_products SET quantity = 0, imei = NULL " +
            "WHERE id = #{id} AND customerId = #{customerId} AND storeId = #{storeId}")
    int clearProductUnits(@Param("id") int id, @Param("customerId") int customerId, @Param("storeId") int storeId);

    @Update("UPDATE plugin_tienda_products p SET quantity = (" +
            "SELECT COUNT(*) FROM plugin_tienda_units u WHERE u.productId = p.id AND u.status = 'available') " +
            "WHERE p.id = #{id} AND p.customerId = #{customerId} AND p.storeId = #{storeId} " +
            "AND EXISTS (SELECT 1 FROM plugin_tienda_units u WHERE u.productId = p.id)")
    int syncProductQuantityFromUnits(@Param("id") int id, @Param("customerId") int customerId,
                                     @Param("storeId") int storeId);

    @Update("UPDATE plugin_tienda_products p SET imei = (" +
            "SELECT u.imei FROM plugin_tienda_units u WHERE u.productId = p.id AND u.customerId = #{customerId} " +
            "AND u.storeId = #{storeId} AND u.status = 'available' ORDER BY u.id LIMIT 1) " +
            "WHERE p.id = #{id} AND p.customerId = #{customerId} AND p.storeId = #{storeId} " +
            "AND EXISTS (SELECT 1 FROM plugin_tienda_units u WHERE u.productId = p.id)")
    int syncProductImeiFromUnits(@Param("id") int id, @Param("customerId") int customerId,
                                 @Param("storeId") int storeId);

    @Select("SELECT COUNT(*) FROM plugin_tienda_units " +
            "WHERE customerId = #{customerId} AND storeId = #{storeId} AND lower(imei) = lower(#{imei}) " +
            "AND imei <> '' AND id <> COALESCE(#{exceptId}, -1)")
    long countUnitImei(@Param("customerId") int customerId, @Param("storeId") int storeId,
                       @Param("imei") String imei, @Param("exceptId") Integer exceptId);

    @Select("SELECT imeiPhotoContentType AS \"contentType\", imeiPhotoData AS \"data\" " +
            "FROM plugin_tienda_units WHERE id = #{id} AND customerId = #{customerId} AND storeId = #{storeId}")
    ClientPhoto getUnitPhoto(@Param("id") int id, @Param("customerId") int customerId, @Param("storeId") int storeId);

    // --------------------------------------------------------------- clients

    String CLIENT_COLUMNS = "c.id, c.customerId, c.storeId, c.fullName, c.documentNumber, c.address, c.email, " +
            "c.createdAt, c.updatedAt, " +
            "EXISTS (SELECT 1 FROM plugin_tienda_client_photos ph " +
            "        WHERE ph.clientId = c.id AND ph.kind = 'client') AS \"hasPhoto\", " +
            "EXISTS (SELECT 1 FROM plugin_tienda_client_photos ph " +
            "        WHERE ph.clientId = c.id AND ph.kind = 'document') AS \"hasDocumentPhoto\", " +
            "EXISTS (SELECT 1 FROM plugin_tienda_client_photos ph " +
            "        WHERE ph.clientId = c.id AND ph.kind = 'document_back') AS \"hasDocumentBackPhoto\", " +
            "EXISTS (SELECT 1 FROM plugin_tienda_client_photos ph " +
            "        WHERE ph.clientId = c.id AND ph.kind = 'rif') AS \"hasRifPhoto\", " +
            "COALESCE((SELECT SUM(s.total - COALESCE((SELECT SUM(p.amount) FROM plugin_tienda_payments p " +
            "        WHERE p.saleId = s.id), 0)) FROM plugin_tienda_sales s " +
            "        WHERE s.clientId = c.id AND s.customerId = c.customerId " +
            "        AND s.total > COALESCE((SELECT SUM(p.amount) FROM plugin_tienda_payments p WHERE p.saleId = s.id), 0)), 0) " +
            "        AS \"totalDue\", " +
            "EXISTS (SELECT 1 FROM plugin_tienda_sales s " +
            "        WHERE s.clientId = c.id AND s.customerId = c.customerId AND s.cash = FALSE " +
            "        AND s.total > COALESCE((SELECT SUM(p.amount) FROM plugin_tienda_payments p WHERE p.saleId = s.id), 0)) " +
            "        AS \"creditActive\"";

    @Select("SELECT " + CLIENT_COLUMNS + " FROM plugin_tienda_clients c " +
            "WHERE c.customerId = #{customerId} AND c.storeId = #{storeId} ORDER BY lower(c.fullName)")
    List<Client> listClients(@Param("customerId") int customerId, @Param("storeId") int storeId);

    @Select("SELECT " + CLIENT_COLUMNS + " FROM plugin_tienda_clients c " +
            "WHERE c.id = #{id} AND c.customerId = #{customerId} AND c.storeId = #{storeId}")
    Client getClient(@Param("id") int id, @Param("customerId") int customerId, @Param("storeId") int storeId);

    @Select("SELECT " + CLIENT_COLUMNS + " FROM plugin_tienda_clients c " +
            "WHERE c.customerId = #{customerId} AND c.storeId = #{storeId} " +
            "AND lower(c.documentNumber) = lower(#{documentNumber})")
    Client findClientByDocument(@Param("customerId") int customerId, @Param("storeId") int storeId,
                                @Param("documentNumber") String documentNumber);

    @Insert("INSERT INTO plugin_tienda_clients " +
            "(customerId, storeId, fullName, documentNumber, address, email, createdAt, updatedAt) " +
            "VALUES (#{customerId}, #{storeId}, #{fullName}, #{documentNumber}, #{address}, #{email}, #{createdAt}, " +
            "#{updatedAt})")
    @Options(useGeneratedKeys = true, keyProperty = "id")
    void insertClient(Client client);

    @Update("UPDATE plugin_tienda_clients SET fullName = #{fullName}, documentNumber = #{documentNumber}, " +
            "address = #{address}, email = #{email}, updatedAt = #{updatedAt} " +
            "WHERE id = #{id} AND customerId = #{customerId} AND storeId = #{storeId}")
    int updateClient(Client client);

    @Delete("DELETE FROM plugin_tienda_clients " +
            "WHERE id = #{id} AND customerId = #{customerId} AND storeId = #{storeId}")
    int deleteClient(@Param("id") int id, @Param("customerId") int customerId, @Param("storeId") int storeId);

    @Select("SELECT contentType, data FROM plugin_tienda_client_photos " +
            "WHERE clientId = #{clientId} AND kind = #{kind}")
    ClientPhoto getClientPhoto(@Param("clientId") int clientId, @Param("kind") String kind);

    @Insert("INSERT INTO plugin_tienda_client_photos (clientId, kind, contentType, data, updatedAt) " +
            "VALUES (#{clientId}, #{kind}, #{contentType}, #{data}, #{updatedAt}) " +
            "ON CONFLICT (clientId, kind) DO UPDATE SET contentType = EXCLUDED.contentType, " +
            "data = EXCLUDED.data, updatedAt = EXCLUDED.updatedAt")
    void upsertClientPhoto(@Param("clientId") int clientId, @Param("kind") String kind,
                           @Param("contentType") String contentType, @Param("data") String data,
                           @Param("updatedAt") long updatedAt);

    // ------------------------------------------------------- mobile photo sessions

    @Insert("INSERT INTO plugin_tienda_photo_sessions " +
            "(token, customerId, userId, createdAt, expiresAt, slots, photos) " +
            "VALUES (#{token}, #{customerId}, #{userId}, #{createdAt}, #{expiresAt}, #{slotsJson}, #{photosJson})")
    void insertPhotoSession(PhotoSession session);

    @Select("SELECT token, customerId, userId, createdAt, expiresAt, " +
            "clientPhoto, documentPhoto, documentBackPhoto, " +
            "slots AS \"slotsJson\", photos AS \"photosJson\" " +
            "FROM plugin_tienda_photo_sessions WHERE token = #{token}")
    PhotoSession getPhotoSession(@Param("token") String token);

    @Update("UPDATE plugin_tienda_photo_sessions SET photos = #{photosJson} WHERE token = #{token}")
    int setPhotoSessionPhotos(@Param("token") String token, @Param("photosJson") String photosJson);

    @Update("UPDATE plugin_tienda_photo_sessions SET clientPhoto = #{photo} WHERE token = #{token}")
    int setPhotoSessionClient(@Param("token") String token, @Param("photo") String photo);

    @Update("UPDATE plugin_tienda_photo_sessions SET documentPhoto = #{photo} WHERE token = #{token}")
    int setPhotoSessionDocument(@Param("token") String token, @Param("photo") String photo);

    @Update("UPDATE plugin_tienda_photo_sessions SET documentBackPhoto = #{photo} WHERE token = #{token}")
    int setPhotoSessionDocumentBack(@Param("token") String token, @Param("photo") String photo);

    @Delete("DELETE FROM plugin_tienda_photo_sessions WHERE token = #{token}")
    int deletePhotoSession(@Param("token") String token);

    @Delete("DELETE FROM plugin_tienda_photo_sessions WHERE expiresAt < #{now}")
    int deleteExpiredPhotoSessions(@Param("now") long now);

    // ----------------------------------------------------------------- sales

    @Insert("INSERT INTO plugin_tienda_sales " +
            "(customerId, storeId, productId, productName, quantity, unitSalePrice, unitPurchasePrice, total, profit, " +
            "clientId, clientName, documentNumber, installments, frequency, installmentAmount, initialPayment, cash, " +
            "unitId, unitImei, soldAt) " +
            "VALUES (#{customerId}, #{storeId}, #{productId}, #{productName}, #{quantity}, #{unitSalePrice}, " +
            "#{unitPurchasePrice}, #{total}, #{profit}, #{clientId}, #{clientName}, #{documentNumber}, " +
            "#{installments}, #{frequency}, #{installmentAmount}, #{initialPayment}, #{cash}, #{unitId}, " +
            "#{unitImei}, #{soldAt})")
    @Options(useGeneratedKeys = true, keyProperty = "id")
    void insertSale(Sale sale);

    String SALE_COLUMNS = "s.id, s.customerId, s.storeId, s.productId, s.productName, s.quantity, " +
            "s.unitSalePrice, s.unitPurchasePrice, s.total, s.profit, s.clientId, s.clientName, " +
            "s.documentNumber, s.installments, s.frequency, s.installmentAmount, s.initialPayment, s.cash, " +
            "s.unitId, s.unitImei, s.soldAt, " +
            "COALESCE((SELECT SUM(p.amount) FROM plugin_tienda_payments p WHERE p.saleId = s.id), 0) AS paid, " +
            "(s.total - COALESCE((SELECT SUM(p.amount) FROM plugin_tienda_payments p WHERE p.saleId = s.id), 0)) " +
            "  AS balance, " +
            "EXISTS (SELECT 1 FROM plugin_tienda_sale_documents d WHERE d.saleId = s.id) AS \"hasDocument\"";

    @Select("SELECT " + SALE_COLUMNS + " " +
            "FROM plugin_tienda_sales s WHERE s.customerId = #{customerId} AND s.storeId = #{storeId} " +
            "ORDER BY s.soldAt DESC LIMIT #{limit}")
    List<Sale> listSales(@Param("customerId") int customerId, @Param("storeId") int storeId,
                         @Param("limit") int limit);

    @Select("SELECT " + SALE_COLUMNS + " " +
            "FROM plugin_tienda_sales s WHERE s.customerId = #{customerId} AND s.storeId = #{storeId} " +
            "ORDER BY s.soldAt DESC")
    List<Sale> listAllSales(@Param("customerId") int customerId, @Param("storeId") int storeId);

    @Select("SELECT " + SALE_COLUMNS + " " +
            "FROM plugin_tienda_sales s WHERE s.unitImei IS NOT NULL AND s.unitImei != '' ORDER BY s.id")
    List<Sale> listSalesForAutomation();

    @Select("SELECT number FROM devices WHERE customerId = #{customerId} " +
            "AND lower(trim(imei)) = lower(trim(#{imei})) ORDER BY id LIMIT 1")
    String findDeviceNumberByImei(@Param("customerId") int customerId, @Param("imei") String imei);

    @Select("SELECT COALESCE(SUM(s.total - COALESCE((SELECT SUM(p.amount) FROM plugin_tienda_payments p " +
            "WHERE p.saleId = s.id), 0)), 0) FROM plugin_tienda_sales s " +
            "WHERE s.customerId = #{customerId} AND s.storeId = #{storeId} AND s.clientId = #{clientId} " +
            "AND s.total > COALESCE((SELECT SUM(p.amount) FROM plugin_tienda_payments p WHERE p.saleId = s.id), 0)")
    java.math.BigDecimal sumClientDue(@Param("customerId") int customerId, @Param("storeId") int storeId,
                                      @Param("clientId") int clientId);

    @Select("SELECT commandId FROM plugin_tienda_payment_actions " +
            "WHERE saleId = #{saleId} AND installmentNumber = #{installmentNumber} AND action = #{action}")
    Integer findPaymentActionCommandId(@Param("saleId") int saleId,
                                       @Param("installmentNumber") int installmentNumber,
                                       @Param("action") String action);

    @Select("SELECT MAX(sentAt) FROM plugin_tienda_payment_actions " +
            "WHERE saleId = #{saleId} AND action = #{action}")
    Long latestPaymentActionSentAt(@Param("saleId") int saleId, @Param("action") String action);

    @Insert("INSERT INTO plugin_tienda_payment_actions " +
            "(customerId, storeId, saleId, installmentNumber, action, deviceNumber, commandId, sentAt) " +
            "VALUES (#{customerId}, #{storeId}, #{saleId}, #{installmentNumber}, #{action}, #{deviceNumber}, " +
            "#{commandId}, #{sentAt}) ON CONFLICT (saleId, installmentNumber, action) DO NOTHING")
    int insertPaymentAction(@Param("customerId") int customerId, @Param("storeId") int storeId,
                            @Param("saleId") int saleId, @Param("installmentNumber") int installmentNumber,
                            @Param("action") String action, @Param("deviceNumber") String deviceNumber,
                            @Param("commandId") Integer commandId, @Param("sentAt") long sentAt);

    @Update("UPDATE plugin_tienda_payment_actions SET deviceNumber = #{deviceNumber}, " +
            "commandId = #{commandId}, sentAt = #{sentAt} " +
            "WHERE saleId = #{saleId} AND installmentNumber = #{installmentNumber} AND action = #{action}")
    int updatePaymentAction(@Param("saleId") int saleId, @Param("installmentNumber") int installmentNumber,
                            @Param("action") String action, @Param("deviceNumber") String deviceNumber,
                            @Param("commandId") Integer commandId, @Param("sentAt") long sentAt);

    @Select("SELECT status FROM agentCommand WHERE id = #{id}")
    String getAgentCommandStatus(@Param("id") int id);

    @Select("SELECT COUNT(*) AS \"salesCount\", COALESCE(SUM(quantity), 0) AS \"unitsSold\", " +
            "COALESCE(SUM(total), 0) AS \"revenue\", COALESCE(SUM(profit), 0) AS \"profit\" " +
            "FROM plugin_tienda_sales WHERE customerId = #{customerId} AND storeId = #{storeId} " +
            "AND soldAt >= #{fromMillis}")
    PeriodStats aggregate(@Param("customerId") int customerId, @Param("storeId") int storeId,
                          @Param("fromMillis") long fromMillis);

    // -------------------------------------------------------- client history and payments

    @Select("SELECT " + SALE_COLUMNS + " " +
            "FROM plugin_tienda_sales s " +
            "WHERE s.customerId = #{customerId} AND s.storeId = #{storeId} AND s.clientId = #{clientId} " +
            "ORDER BY s.soldAt DESC")
    List<Sale> listSalesByClient(@Param("customerId") int customerId, @Param("storeId") int storeId,
                                 @Param("clientId") int clientId);

    @Select("SELECT " + SALE_COLUMNS + " " +
            "FROM plugin_tienda_sales s " +
            "WHERE s.id = #{id} AND s.customerId = #{customerId} AND s.storeId = #{storeId}")
    Sale getSale(@Param("id") int id, @Param("customerId") int customerId, @Param("storeId") int storeId);

    @Insert("INSERT INTO plugin_tienda_payments " +
            "(customerId, storeId, saleId, installmentNumber, amount, reference, paidAt) " +
            "VALUES (#{customerId}, #{storeId}, #{saleId}, #{installmentNumber}, #{amount}, #{reference}, #{paidAt})")
    @Options(useGeneratedKeys = true, keyProperty = "id")
    void insertPayment(Payment payment);

    @Select("SELECT id, customerId, storeId, saleId, installmentNumber, amount, reference, paidAt " +
            "FROM plugin_tienda_payments " +
            "WHERE saleId = #{saleId} AND customerId = #{customerId} AND storeId = #{storeId} " +
            "ORDER BY installmentNumber, paidAt")
    List<Payment> listPaymentsForSale(@Param("saleId") int saleId, @Param("customerId") int customerId,
                                      @Param("storeId") int storeId);

    // ----------------------------------------------------- sale references

    @Insert("INSERT INTO plugin_tienda_sale_references " +
            "(customerId, storeId, saleId, position, fullName, phone, documentNumber, relationship, " +
            "photoContentType, photoData, createdAt) " +
            "VALUES (#{customerId}, #{storeId}, #{saleId}, #{position}, #{fullName}, #{phone}, #{documentNumber}, " +
            "#{relationship}, #{photoContentType}, #{photoData}, #{createdAt})")
    @Options(useGeneratedKeys = true, keyProperty = "id")
    void insertSaleReference(SaleReference reference);

    @Select("SELECT id, saleId, position, fullName, phone, documentNumber, relationship, createdAt, " +
            "(photoData IS NOT NULL) AS \"hasPhoto\" " +
            "FROM plugin_tienda_sale_references WHERE saleId = #{saleId} AND customerId = #{customerId} " +
            "AND storeId = #{storeId} ORDER BY position")
    List<SaleReference> listSaleReferences(@Param("saleId") int saleId, @Param("customerId") int customerId,
                                           @Param("storeId") int storeId);

    @Select("SELECT photoContentType AS \"contentType\", photoData AS \"data\" " +
            "FROM plugin_tienda_sale_references WHERE saleId = #{saleId} AND position = #{position} " +
            "AND customerId = #{customerId} AND storeId = #{storeId}")
    ClientPhoto getSaleReferencePhoto(@Param("saleId") int saleId, @Param("position") int position,
                                      @Param("customerId") int customerId, @Param("storeId") int storeId);

    // -------------------------------------------------------- sale documents

    @Insert("INSERT INTO plugin_tienda_sale_documents " +
            "(saleId, customerId, storeId, clientId, contentType, data, fileName, createdAt) " +
            "VALUES (#{saleId}, #{customerId}, #{storeId}, #{clientId}, #{contentType}, #{data}, #{fileName}, " +
            "#{createdAt}) " +
            "ON CONFLICT (saleId) DO UPDATE SET contentType = EXCLUDED.contentType, data = EXCLUDED.data, " +
            "fileName = EXCLUDED.fileName, createdAt = EXCLUDED.createdAt, clientId = EXCLUDED.clientId")
    void upsertSaleDocument(@Param("saleId") int saleId, @Param("customerId") int customerId,
                            @Param("storeId") int storeId, @Param("clientId") Integer clientId,
                            @Param("contentType") String contentType, @Param("data") String data,
                            @Param("fileName") String fileName, @Param("createdAt") long createdAt);

    @Select("SELECT contentType, data FROM plugin_tienda_sale_documents " +
            "WHERE saleId = #{saleId} AND customerId = #{customerId} AND storeId = #{storeId}")
    ClientPhoto getSaleDocument(@Param("saleId") int saleId, @Param("customerId") int customerId,
                                @Param("storeId") int storeId);
}
