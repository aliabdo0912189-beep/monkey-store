
async function checkout() {
    if (checkoutRunning) return;

    if (!currentUser) {
        closeCart();
        openAccount();
        accountMessage("سجّل الدخول أو أنشئ حساباً جديداً أولاً، ثم أرسل طلب التسعير.");
        return;
    }

    const name = $("customerName").value.trim();
    const phone = $("customerPhone").value.trim();
    const address = $("customerAddress").value.trim();
    const rows = getCartRows();

    if (!name || !phone) {
        showCheckoutMessage("أدخل الاسم ورقم الجوال أولاً.");
        return;
    }

    if (!rows.length) {
        showCheckoutMessage("السلة فارغة.");
        return;
    }

    for (const x of rows) {
        const n = Number(x.product.price_sdg);
        if (!Number.isFinite(n) || n <= 0) {
            showCheckoutMessage("يوجد سعر غير صالح. تواصل مع الإدارة.");
            return;
        }
    }

    const total = calculateTotal(rows);
    const orderId = makeOrderId();
    const trackingCode = "MK-" + orderId.replace(/-/g, "").slice(0, 10).toUpperCase();

    checkoutRunning = true;
    $("checkoutBtn").disabled = true;
    showCheckoutMessage("جارٍ إرسال طلب التسعير...");

    try {
        const { error: oe } = await db.from("orders").insert({
            id: orderId,
            tracking_code: trackingCode,
            customer_name: name,
            customer_phone: phone,
            customer_address: address || null,
            customer_id: currentUser.id,
            user_id: currentUser.id,
            notes: "طلب تسعير من متجر MONKEY",
            total_sdg: total,
            status: "new",
            quote_status: "pending"
        });

        if (oe) throw new Error("تعذر حفظ الطلب: " + oe.message);

        const items = rows.map(x => ({
            order_id: orderId,
            product_id: x.product.id,
            product_name: x.product.name,
            quantity: x.quantity,
            unit_price_sdg: Number(x.product.price_sdg)
        }));

        const { error: ie } = await db.from("order_items").insert(items);

        if (ie) {
            showCheckoutMessage(
                "تم إنشاء الطلب لكن تعذر حفظ تفاصيل القطع. لا تعاود الطلب الآن. رقم التتبع: " + trackingCode
            );
            console.error(ie);
            return;
        }

        $("lastOrderCode").textContent = trackingCode;
        $("lastOrderNotice").classList.remove("hidden");
        $("trackCode").value = trackingCode;
        $("trackPhone").value = phone;

        cart.clear();
        updateCartBadge();
        closeCart();

        showCheckoutMessage("تم إرسال طلب التسعير. سيظهر عرض السعر في حسابك بعد مراجعة الإدارة.");
        toast("تم إرسال طلب التسعير. رقم التتبع: " + trackingCode);

        await loadMyOrders();

    } catch (e) {
        console.error(e);
        showCheckoutMessage(e.message || "حدث خطأ أثناء إرسال طلب التسعير.");
    } finally {
        checkoutRunning = false;
        $("checkoutBtn").disabled = getCartRows().length === 0;
    }
}
