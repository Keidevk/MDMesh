package com.mdmesh.tienda.persistence.mapper;

import com.mdmesh.tienda.persistence.domain.Client;
import com.mdmesh.tienda.persistence.domain.ClientPhoto;
import com.mdmesh.tienda.persistence.domain.Payment;
import com.mdmesh.tienda.persistence.domain.PeriodStats;
import com.mdmesh.tienda.persistence.domain.PhotoSession;
import com.mdmesh.tienda.persistence.domain.Product;
import com.mdmesh.tienda.persistence.domain.Sale;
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

    @Select("SELECT id, customerId, name, address, phone, createdAt " +
            "FROM plugin_tienda_stores WHERE customerId = #{customerId} ORDER BY lower(name)")
    List<Store> listStoreRows(@Param("customerId") int customerId);

    @Select("SELECT s.id, s.customerId, s.name, s.address, s.phone, s.createdAt, " +
            "(SELECT COUNT(*) FROM plugin_tienda_clients c WHERE c.storeId = s.id) AS \"clientsCount\", " +
            "(SELECT COUNT(*) FROM plugin_tienda_products p WHERE p.storeId = s.id) AS \"productsCount\", " +
            "(SELECT COALESCE(SUM(p.quantity), 0) FROM plugin_tienda_products p WHERE p.storeId = s.id) AS \"unitsInStock\", " +
            "(SELECT COUNT(*) FROM plugin_tienda_sales x WHERE x.storeId = s.id) AS \"salesCount\", " +
            "(SELECT COALESCE(SUM(x.total), 0) FROM plugin_tienda_sales x WHERE x.storeId = s.id) AS \"revenue\", " +
            "(SELECT COALESCE(SUM(x.profit), 0) FROM plugin_tienda_sales x WHERE x.storeId = s.id) AS \"profit\" " +
            "FROM plugin_tienda_stores s WHERE s.customerId = #{customerId} ORDER BY lower(s.name)")
    List<Store> listStores(@Param("customerId") int customerId);

    @Select("SELECT id, customerId, name, address, phone, createdAt " +
            "FROM plugin_tienda_stores WHERE id = #{id} AND customerId = #{customerId}")
    Store getStore(@Param("id") int id, @Param("customerId") int customerId);

    @Select("SELECT id, customerId, name, address, phone, createdAt " +
            "FROM plugin_tienda_stores WHERE customerId = #{customerId} ORDER BY id LIMIT 1")
    Store getFirstStore(@Param("customerId") int customerId);

    @Select("SELECT COUNT(*) FROM plugin_tienda_stores WHERE customerId = #{customerId}")
    long countStores(@Param("customerId") int customerId);

    @Select("SELECT COUNT(*) FROM plugin_tienda_stores " +
            "WHERE customerId = #{customerId} AND lower(name) = lower(#{name}) " +
            "AND id <> COALESCE(#{exceptId}, -1)")
    long countStoreName(@Param("customerId") int customerId, @Param("name") String name,
                        @Param("exceptId") Integer exceptId);

    @Insert("INSERT INTO plugin_tienda_stores (customerId, name, address, phone, createdAt) " +
            "VALUES (#{customerId}, #{name}, #{address}, #{phone}, #{createdAt})")
    @Options(useGeneratedKeys = true, keyProperty = "id")
    void insertStore(Store store);

    @Update("UPDATE plugin_tienda_stores SET name = #{name}, address = #{address}, phone = #{phone} " +
            "WHERE id = #{id} AND customerId = #{customerId}")
    int updateStore(Store store);

    @Delete("DELETE FROM plugin_tienda_stores WHERE id = #{id} AND customerId = #{customerId}")
    int deleteStore(@Param("id") int id, @Param("customerId") int customerId);

    // -------------------------------------------------------- store administrators

    @Select("SELECT s.id, s.customerId, s.name, s.address, s.phone, s.createdAt " +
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

    @Select("SELECT id, customerId, storeId, name, brand, imei, quantity, purchasePrice, salePrice, " +
            "installments, frequency, createdAt " +
            "FROM plugin_tienda_products WHERE customerId = #{customerId} AND storeId = #{storeId} " +
            "ORDER BY createdAt DESC")
    List<Product> listProducts(@Param("customerId") int customerId, @Param("storeId") int storeId);

    @Select("SELECT id, customerId, storeId, name, brand, imei, quantity, purchasePrice, salePrice, " +
            "installments, frequency, createdAt " +
            "FROM plugin_tienda_products WHERE id = #{id} AND customerId = #{customerId} AND storeId = #{storeId}")
    Product getProduct(@Param("id") int id, @Param("customerId") int customerId, @Param("storeId") int storeId);

    @Insert("INSERT INTO plugin_tienda_products " +
            "(customerId, storeId, name, brand, imei, quantity, purchasePrice, salePrice, installments, frequency, " +
            "createdAt) " +
            "VALUES (#{customerId}, #{storeId}, #{name}, #{brand}, #{imei}, #{quantity}, #{purchasePrice}, " +
            "#{salePrice}, #{installments}, #{frequency}, #{createdAt})")
    @Options(useGeneratedKeys = true, keyProperty = "id")
    void insertProduct(Product product);

    @Update("UPDATE plugin_tienda_products SET name = #{name}, brand = #{brand}, imei = #{imei}, " +
            "quantity = #{quantity}, purchasePrice = #{purchasePrice}, salePrice = #{salePrice}, " +
            "installments = #{installments}, frequency = #{frequency} " +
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

    // --------------------------------------------------------------- clients

    @Select("SELECT c.id, c.customerId, c.storeId, c.fullName, c.documentNumber, c.address, c.createdAt, " +
            "c.updatedAt, " +
            "EXISTS (SELECT 1 FROM plugin_tienda_client_photos ph " +
            "        WHERE ph.clientId = c.id AND ph.kind = 'client') AS \"hasPhoto\", " +
            "EXISTS (SELECT 1 FROM plugin_tienda_client_photos ph " +
            "        WHERE ph.clientId = c.id AND ph.kind = 'document') AS \"hasDocumentPhoto\", " +
            "EXISTS (SELECT 1 FROM plugin_tienda_client_photos ph " +
            "        WHERE ph.clientId = c.id AND ph.kind = 'document_back') AS \"hasDocumentBackPhoto\" " +
            "FROM plugin_tienda_clients c " +
            "WHERE c.customerId = #{customerId} AND c.storeId = #{storeId} ORDER BY lower(c.fullName)")
    List<Client> listClients(@Param("customerId") int customerId, @Param("storeId") int storeId);

    @Select("SELECT c.id, c.customerId, c.storeId, c.fullName, c.documentNumber, c.address, c.createdAt, " +
            "c.updatedAt, " +
            "EXISTS (SELECT 1 FROM plugin_tienda_client_photos ph " +
            "        WHERE ph.clientId = c.id AND ph.kind = 'client') AS \"hasPhoto\", " +
            "EXISTS (SELECT 1 FROM plugin_tienda_client_photos ph " +
            "        WHERE ph.clientId = c.id AND ph.kind = 'document') AS \"hasDocumentPhoto\", " +
            "EXISTS (SELECT 1 FROM plugin_tienda_client_photos ph " +
            "        WHERE ph.clientId = c.id AND ph.kind = 'document_back') AS \"hasDocumentBackPhoto\" " +
            "FROM plugin_tienda_clients c " +
            "WHERE c.id = #{id} AND c.customerId = #{customerId} AND c.storeId = #{storeId}")
    Client getClient(@Param("id") int id, @Param("customerId") int customerId, @Param("storeId") int storeId);

    @Select("SELECT c.id, c.customerId, c.storeId, c.fullName, c.documentNumber, c.address, c.createdAt, " +
            "c.updatedAt, " +
            "EXISTS (SELECT 1 FROM plugin_tienda_client_photos ph " +
            "        WHERE ph.clientId = c.id AND ph.kind = 'client') AS \"hasPhoto\", " +
            "EXISTS (SELECT 1 FROM plugin_tienda_client_photos ph " +
            "        WHERE ph.clientId = c.id AND ph.kind = 'document') AS \"hasDocumentPhoto\", " +
            "EXISTS (SELECT 1 FROM plugin_tienda_client_photos ph " +
            "        WHERE ph.clientId = c.id AND ph.kind = 'document_back') AS \"hasDocumentBackPhoto\" " +
            "FROM plugin_tienda_clients c " +
            "WHERE c.customerId = #{customerId} AND c.storeId = #{storeId} " +
            "AND lower(c.documentNumber) = lower(#{documentNumber})")
    Client findClientByDocument(@Param("customerId") int customerId, @Param("storeId") int storeId,
                                @Param("documentNumber") String documentNumber);

    @Insert("INSERT INTO plugin_tienda_clients " +
            "(customerId, storeId, fullName, documentNumber, address, createdAt, updatedAt) " +
            "VALUES (#{customerId}, #{storeId}, #{fullName}, #{documentNumber}, #{address}, #{createdAt}, " +
            "#{updatedAt})")
    @Options(useGeneratedKeys = true, keyProperty = "id")
    void insertClient(Client client);

    @Update("UPDATE plugin_tienda_clients SET fullName = #{fullName}, documentNumber = #{documentNumber}, " +
            "address = #{address}, updatedAt = #{updatedAt} " +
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
            "(token, customerId, userId, createdAt, expiresAt) " +
            "VALUES (#{token}, #{customerId}, #{userId}, #{createdAt}, #{expiresAt})")
    void insertPhotoSession(PhotoSession session);

    @Select("SELECT token, customerId, userId, createdAt, expiresAt, " +
            "clientPhoto, documentPhoto, documentBackPhoto " +
            "FROM plugin_tienda_photo_sessions WHERE token = #{token}")
    PhotoSession getPhotoSession(@Param("token") String token);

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
            "clientId, clientName, documentNumber, installments, frequency, installmentAmount, initialPayment, soldAt) " +
            "VALUES (#{customerId}, #{storeId}, #{productId}, #{productName}, #{quantity}, #{unitSalePrice}, " +
            "#{unitPurchasePrice}, #{total}, #{profit}, #{clientId}, #{clientName}, #{documentNumber}, " +
            "#{installments}, #{frequency}, #{installmentAmount}, #{initialPayment}, #{soldAt})")
    @Options(useGeneratedKeys = true, keyProperty = "id")
    void insertSale(Sale sale);

    @Select("SELECT id, customerId, storeId, productId, productName, quantity, unitSalePrice, unitPurchasePrice, " +
            "total, profit, clientId, clientName, documentNumber, installments, frequency, installmentAmount, soldAt " +
            "FROM plugin_tienda_sales WHERE customerId = #{customerId} AND storeId = #{storeId} " +
            "ORDER BY soldAt DESC LIMIT #{limit}")
    List<Sale> listSales(@Param("customerId") int customerId, @Param("storeId") int storeId,
                         @Param("limit") int limit);

    @Select("SELECT COUNT(*) AS \"salesCount\", COALESCE(SUM(quantity), 0) AS \"unitsSold\", " +
            "COALESCE(SUM(total), 0) AS \"revenue\", COALESCE(SUM(profit), 0) AS \"profit\" " +
            "FROM plugin_tienda_sales WHERE customerId = #{customerId} AND storeId = #{storeId} " +
            "AND soldAt >= #{fromMillis}")
    PeriodStats aggregate(@Param("customerId") int customerId, @Param("storeId") int storeId,
                          @Param("fromMillis") long fromMillis);

    // -------------------------------------------------------- client history and payments

    @Select("SELECT s.id, s.customerId, s.storeId, s.productId, s.productName, s.quantity, " +
            "s.unitSalePrice, s.unitPurchasePrice, s.total, s.profit, s.clientId, s.clientName, " +
            "s.documentNumber, s.installments, s.frequency, s.installmentAmount, s.initialPayment, s.soldAt, " +
            "COALESCE((SELECT SUM(p.amount) FROM plugin_tienda_payments p WHERE p.saleId = s.id), 0) AS paid, " +
            "(s.total - COALESCE((SELECT SUM(p.amount) FROM plugin_tienda_payments p WHERE p.saleId = s.id), 0)) " +
            "  AS balance " +
            "FROM plugin_tienda_sales s " +
            "WHERE s.customerId = #{customerId} AND s.storeId = #{storeId} AND s.clientId = #{clientId} " +
            "ORDER BY s.soldAt DESC")
    List<Sale> listSalesByClient(@Param("customerId") int customerId, @Param("storeId") int storeId,
                                 @Param("clientId") int clientId);

    @Select("SELECT s.id, s.customerId, s.storeId, s.productId, s.productName, s.quantity, " +
            "s.unitSalePrice, s.unitPurchasePrice, s.total, s.profit, s.clientId, s.clientName, " +
            "s.documentNumber, s.installments, s.frequency, s.installmentAmount, s.initialPayment, s.soldAt, " +
            "COALESCE((SELECT SUM(p.amount) FROM plugin_tienda_payments p WHERE p.saleId = s.id), 0) AS paid, " +
            "(s.total - COALESCE((SELECT SUM(p.amount) FROM plugin_tienda_payments p WHERE p.saleId = s.id), 0)) " +
            "  AS balance " +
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
}
