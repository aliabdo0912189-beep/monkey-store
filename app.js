"use strict";

/* MONKEY STORE */

const SUPABASE_URL = "https://imuasdnaomubnlxcjvci.supabase.co";
const SUPABASE_KEY = "sb_publishable_nvxMo7OEi917ycwbfBcf9w_I3NBsNDa";

const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

let currentUser = null;
let products = [];
let cart = new Map();
let checkoutRunning = false;
let activeFilter = "all";
let activeCategory = "all";

const $ = id => document.getElementById(id);

function show(el) {
    if (typeof el === "string") el = $(el);
    if (el) el.classList.remove("hidden");
}

function hide(el) {
    if (typeof el === "string") el = $(el);
    if (el) el.classList.add("hidden");
}

function toast(message) {
    const el = $("toast");
    if (!el) return;
    el.textContent = message;
    el.style.display = "block";
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => el.style.display = "none", 3500);
}

function accountMessage(message) {
    if ($("accountMessage")) $("accountMessage").textContent = message;
}

function showCheckoutMessage(message) {
    if ($("checkoutMessage")) $("checkoutMessage").textContent = message;
}

function formatPrice(value) {
    return Number(value || 0).toLocaleString("en-US") + " ج.س";
}

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, c => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[c]);
}

function getProductImage(product) {
    const images = Array.isArray(product.image_urls)
        ? product.image_urls
        : [];

    return images[0] || "./monkey-logo.png";
}

function getProductImages(product) {
    return Array.isArray(product.image_urls)
        ? product.image_urls.filter(Boolean)
        : [];
}

function getCartRows() {
    return [...cart.entries()].map(([id, quantity]) => ({
        product: products.find(p => String(p.id) === String(id)),
        quantity
    })).filter(x => x.product);
}

function calculateTotal(rows) {
    return rows.reduce((sum, x) =>
        sum + Number(x.product.price_sdg || 0) * x.quantity, 0
    );
}

function makeOrderId() {
    return crypto.randomUUID();
}

/* التنقل والنوافذ */

function openCart() {
    renderCart();
    show("cartModal");
}

function closeCart() {
    hide("cartModal");
}

function openAccount() {
    show("accountModal");
    updateAccountUI();
}

function closeAccount() {
    hide("accountModal");
}

function openTracking() {
    show("trackingModal");
}

function closeTracking() {
    hide("trackingModal");
}

function openDrawer() {
    show("drawerBackdrop");
    show("sideDrawer");
}

function closeDrawer() {
    hide("drawerBackdrop");
    hide("sideDrawer");
}

function openAbout() {
    closeDrawer();
    $("about")?.scrollIntoView({ behavior: "smooth" });
}

function openImage(url, caption = "") {
    $("largeProductImage").src = url;
    $("imageModalCaption").textContent = caption;
    show("imageModal");
}

function closeImage() {
    hide("imageModal");
}

/* تحميل المنتجات */

async function loadProducts() {
    const grid = $("productGrid");

    try {
        const { data, error } = await db
            .from("products")
            .select("*")
            .eq("available", true)
            .order("created_at", { ascending: false });

        if (error) throw error;

        products = data || [];
        renderProducts();
        fillCarFilters();

    } catch (error) {
        console.error(error);
        if (grid) {
            grid.innerHTML =
                '<div class="empty">تعذر تحميل المنتجات. تحقق من اتصال الإنترنت وحاول مجدداً.</div>';
        }
    }
}

function renderProducts() {
    const grid = $("productGrid");
    if (!grid) return;

    const search = ($("search")?.value || "").trim().toLowerCase();
    const make = $("carMakeFilter")?.value || "all";
    const model = $("carModelFilter")?.value || "all";

    let list = products.filter(p => {
        const text = [
            p.name,
            p.description,
            p.car_make,
            p.car_model,
            p.category
        ].join(" ").toLowerCase();

        if (search && !text.includes(search)) return false;

        if (activeFilter === "new" && p.condition !== "new") return false;
        if (activeFilter === "used" && p.condition !== "used") return false;

        if (make !== "all" && p.car_make !== make) return false;
        if (model !== "all" && p.car_model !== model) return false;

        if (activeCategory !== "all") {
            const category = String(p.category || "").toLowerCase();

            const aliases = {
                electronics: ["electronics", "إلكترونيات", "الكترونيات"],
                car_accessories: ["car_accessories", "إكسسوارات السيارات", "اكسسوارات السيارات"],
                car_parts: ["car_parts", "قطع غيار السيارات"]
            };

            if (!(aliases[activeCategory] || [activeCategory]).includes(category)) {
                return false;
            }
        }

        return true;
    });

    if (!list.length) {
        grid.innerHTML = '<div class="empty">لا توجد منتجات مطابقة لبحثك حالياً.</div>';
        return;
    }

    grid.innerHTML = list.map(p => {
        const image = getProductImage(p);
        const condition = p.condition === "new" ? "جديد" :
            p.condition === "used" ? "مستعمل" : "";

        const category = String(p.category || "").toLowerCase();
        const isElectronics =
            category === "electronics" ||
            category === "إلكترونيات" ||
            category === "الكترونيات";

        const carInfo = !isElectronics && (p.car_make || p.car_model)
            ? `${escapeHTML(p.car_make || "")} ${escapeHTML(p.car_model || "")} ${escapeHTML(p.model_years || "")}`
            : "";

        const description = p.description || "";

        return `
        <article class="product">
            <button class="product-photo" type="button"
                onclick="openProductDetails('${p.id}')">
                <img src="${escapeHTML(image)}"
                    alt="${escapeHTML(p.name)}"
                    loading="lazy"
                    onerror="this.src='./monkey-logo.png'">
            </button>
            <div class="product-body">
                <h3>${escapeHTML(p.name)}</h3>
                <p>${escapeHTML(description.slice(0, 65))}${description.length > 65 ? "..." : ""}</p>
                <div class="product-meta">${carInfo}</div>
                <span class="condition">${condition}</span>
                <div class="product-bottom">
                    <span class="price">${formatPrice(p.price_sdg)}</span>
                    <button class="order-btn" onclick="addToCart('${p.id}')">
                        أضف إلى السلة
                    </button>
                    <button class="filter" style="width:100%"
                        onclick="openProductDetails('${p.id}')">
                        التفاصيل
                    </button>
                </div>
            </div>
        </article>`;
    }).join("");
}

function fillCarFilters() {
    const makeSelect = $("carMakeFilter");
    const modelSelect = $("carModelFilter");

    if (!makeSelect || !modelSelect) return;

    const currentMake = makeSelect.value;

    const makes = [...new Set(
        products.map(p => p.car_make).filter(Boolean)
    )];

    makeSelect.innerHTML =
        '<option value="all">كل الشركات</option>' +
        makes.map(x =>
            `<option value="${escapeHTML(x)}">${escapeHTML(x)}</option>`
        ).join("");

    if (makes.includes(currentMake)) makeSelect.value = currentMake;

    fillModelFilter();
}

function fillModelFilter() {
    const modelSelect = $("carModelFilter");
    if (!modelSelect) return;

    const make = $("carMakeFilter")?.value || "all";

    const models = [...new Set(
        products
            .filter(p => make === "all" || p.car_make === make)
            .map(p => p.car_model)
            .filter(Boolean)
    )];

    modelSelect.innerHTML =
        '<option value="all">كل الموديلات</option>' +
        models.map(x =>
            `<option value="${escapeHTML(x)}">${escapeHTML(x)}</option>`
        ).join("");
}

/* تفاصيل المنتج والمنتجات المشابهة */

function openProductDetails(id) {
    const p = products.find(x => String(x.id) === String(id));
    if (!p) return;

    const similar = products.filter(x =>
        String(x.id) !== String(p.id) &&
        (
            (p.category && x.category === p.category) ||
            (p.car_make && x.car_make === p.car_make &&
                x.car_model === p.car_model)
        )
    ).slice(0, 4);

    const images = getProductImages(p);
    const image = getProductImage(p);

    const condition = p.condition === "new" ? "جديد" :
        p.condition === "used" ? "مستعمل" : "";

    const category = String(p.category || "").toLowerCase();
    const isElectronics =
        category === "electronics" ||
        category === "إلكترونيات" ||
        category === "الكترونيات";

    const details = `
    <div class="modal-box">
        <div class="modal-head">
            <h2>${escapeHTML(p.name)}</h2>
            <button class="close-btn" onclick="closeProductDetails()">×</button>
        </div>
        <img src="${escapeHTML(image)}"
            style="width:100%;height:230px;object-fit:contain;background:#292929;border-radius:10px"
            onerror="this.src='./monkey-logo.png'">
        <div style="display:flex;gap:7px;overflow:auto;margin:10px 0">
            ${images.map(url => `
                <img src="${escapeHTML(url)}"
                    onclick="openImage('${escapeHTML(url)}','${escapeHTML(p.name)}')"
                    style="width:65px;height:65px;object-fit:contain;background:#292929;border-radius:7px;cursor:pointer">
            `).join("")}
        </div>
        <p style="color:#ccc;line-height:1.9">${escapeHTML(p.description || "لا يوجد وصف إضافي.")}</p>
        <p style="color:var(--orange2)">الحالة: ${condition}</p>
        ${!isElectronics ? `
            <p style="color:#bbb">الشركة: ${escapeHTML(p.car_make || "غير محدد")}</p>
            <p style="color:#bbb">الموديل: ${escapeHTML(p.car_model || "غير محدد")}</p>
            <p style="color:#bbb">سنوات الصنع: ${escapeHTML(p.model_years || "غير محدد")}</p>
        ` : ""}
        <h3 style="color:var(--orange)">${formatPrice(p.price_sdg)}</h3>
        <button class="primary-action" onclick="addToCart('${p.id}');closeProductDetails()">
            أضف إلى السلة
        </button>
        ${similar.length ? `
            <h3 style="color:var(--orange2);margin-top:22px">منتجات مشابهة</h3>
            <div class="products">
                ${similar.map(x => `
                    <div class="product">
                        <button class="product-photo"
                            onclick="openProductDetails('${x.id}')">
                            <img src="${escapeHTML(getProductImage(x))}"
                                onerror="this.src='./monkey-logo.png'">
                        </button>
                        <div class="product-body">
                            <h3>${escapeHTML(x.name)}</h3>
                            <span class="price">${formatPrice(x.price_sdg)}</span>
                            <button class="order-btn"
                                onclick="addToCart('${x.id}')">أضف إلى السلة</button>
                        </div>
                    </div>
                `).join("")}
            </div>
        ` : ""}
    </div>`;

    let modal = $("productDetailsModal");

    if (!modal) {
        modal = document.createElement("div");
        modal.id = "productDetailsModal";
        modal.className = "modal";
        document.body.appendChild(modal);
    }

    modal.innerHTML = details;
    show(modal);
}

function closeProductDetails() {
    hide("productDetailsModal");
}

/* السلة */

function addToCart(id) {
    const p = products.find(x => String(x.id) === String(id));
    if (!p) return;

    const current = cart.get(String(id)) || 0;
    cart.set(String(id), current + 1);

    updateCartBadge();
    toast("تمت إضافة المنتج إلى السلة");
}

function updateCartBadge() {
    const count = [...cart.values()].reduce((a, b) => a + b, 0);
    const badge = $("cartCount");

    if (!badge) return;

    badge.textContent = count;
    count ? show(badge) : hide(badge);
}

function renderCart() {
    const container = $("cartItems");
    if (!container) return;

    const rows = getCartRows();

    if (!rows.length) {
        container.innerHTML = '<div class="empty">السلة فارغة حالياً.</div>';
        $("cartTotal").textContent = formatPrice(0);
        $("checkoutBtn").disabled = true;
        return;
    }

    container.innerHTML = rows.map(x => `
        <div class="cart-row">
            <img class="cart-thumb"
                src="${escapeHTML(getProductImage(x.product))}"
                onclick="openImage('${escapeHTML(getProductImage(x.product))}','${escapeHTML(x.product.name)}')"
                onerror="this.src='./monkey-logo.png'">
            <div class="cart-info">
                <b>${escapeHTML(x.product.name)}</b>
                <small>${formatPrice(x.product.price_sdg)}</small>
                <div class="qty">
                    <button onclick="changeQuantity('${x.product.id}',1)">+</button>
                    <span>${x.quantity}</span>
                    <button onclick="changeQuantity('${x.product.id}',-1)">-</button>
                    <button class="remove" onclick="removeFromCart('${x.product.id}')">حذف</button>
                </div>
            </div>
        </div>
    `).join("");

    $("cartTotal").textContent = formatPrice(calculateTotal(rows));
    $("checkoutBtn").disabled = false;
}

function changeQuantity(id, amount) {
    const key = String(id);
    const next = (cart.get(key) || 0) + amount;

    if (next <= 0) cart.delete(key);
    else cart.set(key, next);

    updateCartBadge();
    renderCart();
}

function removeFromCart(id) {
    cart.delete(String(id));
    updateCartBadge();
    renderCart();
}

/* تسجيل الدخول والحساب */

function updateAccountUI() {
    if (currentUser) {
        show("accountLoggedIn");
        hide("accountLoggedOut");

        $("accountSignedEmail").textContent = currentUser.email || "";

        const metadata = currentUser.user_metadata || {};

        if ($("profileName") && !$("profileName").value)
            $("profileName").value = metadata.full_name || "";

        if ($("profilePhone") && !$("profilePhone").value)
            $("profilePhone").value = metadata.phone || "";

        if ($("profileAddress") && !$("profileAddress").value)
            $("profileAddress").value = metadata.address || "";

        loadMyOrders();
    } else {
        hide("accountLoggedIn");
        show("accountLoggedOut");
    }
}

async function registerAccount() {
    const email = $("accountEmail").value.trim();
    const password = $("accountPassword").value;
    const name = $("accountName").value.trim();
    const phone = $("accountPhone").value.trim();
    const address = $("accountAddress").value.trim();

    if (!email || !password || !name) {
        accountMessage("أدخل البريد الإلكتروني وكلمة المرور والاسم.");
        return;
    }

    if (password.length < 6) {
        accountMessage("كلمة المرور يجب ألا تقل عن 6 أحرف.");
        return;
    }

    accountMessage("جارٍ إنشاء الحساب...");

    const { data, error } = await db.auth.signUp({
        email,
        password,
        options: {
            data: {
                full_name: name,
                phone,
                address
            }
        }
    });

    if (error) {
        accountMessage(error.message);
        return;
    }

    if (data.session) {
        currentUser = data.user;
        accountMessage("تم إنشاء الحساب بنجاح.");
        updateAccountUI();
    } else {
        accountMessage("تم إنشاء الحساب. تحقق من بريدك الإلكتروني لتأكيد التسجيل.");
    }
}

async function loginAccount() {
    const email = $("accountEmail").value.trim();
    const password = $("accountPassword").value;

    if (!email || !password) {
        accountMessage("أدخل البريد الإلكتروني وكلمة المرور.");
        return;
    }

    accountMessage("جارٍ تسجيل الدخول...");

    const { data, error } = await db.auth.signInWithPassword({
        email,
        password
    });

    if (error) {
        accountMessage(error.message);
        return;
    }

    currentUser = data.user;
    accountMessage("تم تسجيل الدخول بنجاح.");
    updateAccountUI();
    toast("مرحباً بك في MONKEY");
}

async function logoutAccount() {
    const { error } = await db.auth.signOut();

    if (error) {
        accountMessage(error.message);
        return;
    }

    currentUser = null;
    cart.clear();
    updateCartBadge();
    updateAccountUI();
    accountMessage("تم تسجيل الخروج.");
}

async function saveProfile() {
    if (!currentUser) return;

    const full_name = $("profileName").value.trim();
    const phone = $("profilePhone").value.trim();
    const address = $("profileAddress").value.trim();

    const { data, error } = await db.auth.updateUser({
        data: { full_name, phone, address }
    });

    if (error) {
        accountMessage(error.message);
        return;
    }

    currentUser = data.user;
    accountMessage("تم حفظ بياناتك بنجاح.");
}

async function resetAccountPassword() {
    const email = $("accountEmail").value.trim();

    if (!email) {
        accountMessage("أدخل بريدك الإلكتروني أولاً.");
        return;
    }

    const redirectTo = window.location.origin + window.location.pathname;

    const { error } = await db.auth.resetPasswordForEmail(email, {
        redirectTo
    });

    accountMessage(error
        ? error.message
        : "تم إرسال رابط استعادة كلمة المرور إلى بريدك الإلكتروني.");
}

/* طلبات العميل */

async function loadMyOrders() {
    if (!currentUser) return;

    const container = $("myOrders");
    if (!container) return;

    container.innerHTML = '<p style="color:#aaa">جارٍ تحميل الطلبات...</p>';

    const { data, error } = await db.rpc("my_orders");

    if (error) {
        console.error(error);
        container.innerHTML = '<p style="color:#f99">تعذر تحميل الطلبات حالياً.</p>';
        return;
    }

    const orders = Array.isArray(data) ? data :
        Array.isArray(data?.orders) ? data.orders : [];

    if (!orders.length) {
        container.innerHTML = '<p style="color:#aaa">لا توجد طلبات سابقة.</p>';
        return;
    }

    container.innerHTML = orders.map(order => {
        const status = order.quote_status || order.status || "pending";

        const statusText = {
            pending: "بانتظار مراجعة الإدارة",
            sent: "عرض السعر متاح",
            approved: "تم قبول عرض السعر",
            rejected: "تم رفض عرض السعر",
            cancelled: "ملغي"
        }[status] || status;

        const items = Array.isArray(order.items) ? order.items : [];

        return `
        <div class="account-order">
            <strong>رقم التتبع: ${escapeHTML(order.tracking_code || "")}</strong>
            <div>حالة الطلب: ${escapeHTML(statusText)}</div>
            <div>الإجمالي: ${formatPrice(order.total_sdg || order.total_sdg_at_quote || 0)}</div>
            ${items.map(item => `
                <div>${escapeHTML(item.product_name || item.name || "")} × ${item.quantity || 1}</div>
            `).join("")}
            ${status === "sent" ? `
                <div style="margin-top:10px;color:var(--orange2)">
                    إجمالي المنتجات: ${Number(order.product_total_sar || 0).toLocaleString("en-US")} ريال
                    <br>مصاريف الشحن: ${Number(order.shipping_cost_sar || 0).toLocaleString("en-US")} ريال
                    <br>الإجمالي: ${Number(order.total_sar || 0).toLocaleString("en-US")} ريال
                </div>
                <div class="account-actions">
                    <button class="primary-action" onclick="updateCustomerQuoteDecision('${order.id}','approved')">قبول العرض</button>
                    <button class="primary-action" style="background:#a33;color:white" onclick="updateCustomerQuoteDecision('${order.id}','rejected')">رفض العرض</button>
                </div>
            ` : ""}
            ${status === "approved" ? `
                <p style="color:var(--orange2)">تم قبول عرض السعر. ستظهر تعليمات التحويل عند توفر بيانات بنكك.</p>
            ` : ""}
        </div>`;
    }).join("");

    await loadBankakSettings();
}

async function updateCustomerQuoteDecision(orderId, decision) {
    if (!currentUser) return;

    if (!["approved", "rejected"].includes(decision)) return;

    const message = decision === "approved"
        ? "هل تريد قبول عرض السعر؟"
        : "هل تريد رفض عرض السعر؟";

    if (!confirm(message)) return;

    const { error } = await db
        .from("orders")
        .update({
            customer_quote_decision: decision,
            customer_quote_decision_at: new Date().toISOString(),
            quote_status: decision
        })
        .eq("id", orderId)
        .eq("user_id", currentUser.id)
        .eq("quote_status", "sent");

    if (error) {
        toast("تعذر تحديث قرارك: " + error.message);
        return;
    }

    toast(decision === "approved" ? "تم قبول عرض السعر." : "تم رفض عرض السعر.");
    await loadMyOrders();
}

/* إعدادات بنكك */

async function loadBankakSettings() {
    const { data, error } = await db
        .from("app_settings")
        .select("*")
        .limit(1);

    if (error || !data?.length) return;

    const settings = data[0];

    document.querySelectorAll(".bankak-info").forEach(el => el.remove());

    if (!settings.bank_payment_enabled) return;

    const approved = document.querySelectorAll(".account-order");

    approved.forEach(orderEl => {
        if (!orderEl.textContent.includes("تم قبول عرض السعر")) return;

        const box = document.createElement("div");
        box.className = "bankak-info";
        box.style.cssText =
            "margin-top:10px;padding:12px;background:#191919;border:1px solid #ff8500;border-radius:9px;line-height:1.9";

        box.innerHTML = `
            <strong style="color:#ffae42">بيانات التحويل البنكي</strong>
            <div>البنك: ${escapeHTML(settings.bank_name || "")}</div>
            <div>رقم الحساب: ${escapeHTML(settings.bank_account_number || "")}</div>
            <div>اسم صاحب الحساب: ${escapeHTML(settings.bank_account_holder || "")}</div>
            <div>${escapeHTML(settings.bank_payment_instructions || "")}</div>
            <button class="primary-action" onclick="sendPaymentNoticeWhatsApp()">
                إرسال إشعار التحويل عبر واتساب
            </button>
        `;

        orderEl.appendChild(box);
    });
}

function sendPaymentNoticeWhatsApp() {
    const phone = "249912189332";
    const message = encodeURIComponent(
        "مرحباً، تم تحويل قيمة طلب من متجر MONKEY. أرجو مراجعة التحويل."
    );

    window.open(`https://wa.me/${phone}?text=${message}`, "_blank");
}

/* إرسال طلب التسعير */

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
    const trackingCode = "MK-" +
        orderId.replace(/-/g, "").slice(0, 10).toUpperCase();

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
                "تم إنشاء الطلب لكن تعذر حفظ تفاصيل القطع. لا تعاود الطلب الآن. رقم التتبع: " +
                trackingCode
            );
            console.error(ie);
            return;
        }

        $("lastOrderCode").textContent = trackingCode;
        show("lastOrderNotice");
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

/* تتبع الطلب */

async function trackOrder() {
    const code = $("trackCode").value.trim();
    const phone = $("trackPhone").value.trim();

    if (!code || !phone) {
        $("trackMessage").textContent = "أدخل رقم التتبع ورقم الهاتف.";
        return;
    }

    $("trackMessage").textContent = "جارٍ البحث عن الطلب...";
    $("trackResult").innerHTML = "";

    const { data, error } = await db.rpc("track_order", {
        p_tracking_code: code,
        p_phone: phone
    });

    if (error) {
        console.error(error);
        $("trackMessage").textContent = "تعذر البحث عن الطلب حالياً.";
        return;
    }

    if (!data || data.error || data.found === false) {
        $("trackMessage").textContent = "لم يتم العثور على طلب بهذه البيانات.";
        return;
    }

    const order = Array.isArray(data) ? data[0] : data;
    if (!order || !order.id) {
        $("trackMessage").textContent = "لم يتم العثور على الطلب.";
        return;
    }

    const status = order.status || "new";

    const steps = [
        ["new", "تم استلام الطلب"],
        ["searching", "جاري البحث عن القطعة وتوفيرها"],
        ["preparing", "التجهيز"],
        ["received", "تم الاستلام"]
    ];

    const currentIndex = steps.findIndex(x => x[0] === status);

    $("trackResult").innerHTML = `
        <div class="track-result">
            <div class="track-code">${escapeHTML(order.tracking_code || code)}</div>
            <div class="track-status">${escapeHTML(status)}</div>
            <ul class="track-steps">
                ${steps.map((step, i) => `
                    <li class="${i <= currentIndex ? "done" : ""}">
                        ${escapeHTML(step[1])}
                    </li>
                `).join("")}
            </ul>
            <div class="track-items">
                ${(order.items || []).map(item => `
                    <div>${escapeHTML(item.product_name || item.name || "")} × ${item.quantity || 1}</div>
                `).join("")}
            </div>
        </div>
    `;

    $("trackMessage").textContent = "";
}

/* أحداث الواجهة */

function setupEvents() {
    $("cartOpen")?.addEventListener("click", openCart);
    $("navCart")?.addEventListener("click", openCart);
    $("cartClose")?.addEventListener("click", closeCart);

    $("accountOpen")?.addEventListener("click", openAccount);
    $("drawerAccount")?.addEventListener("click", () => {
        closeDrawer();
        openAccount();
    });
    $("accountClose")?.addEventListener("click", closeAccount);

    $("menuOpen")?.addEventListener("click", openDrawer);
    $("navMenu")?.addEventListener("click", openDrawer);
    $("drawerClose")?.addEventListener("click", closeDrawer);
    $("drawerBackdrop")?.addEventListener("click", closeDrawer);

    $("navHome")?.addEventListener("click", () => {
        window.scrollTo({ top: 0, behavior: "smooth" });
    });

    $("navAbout")?.addEventListener("click", openAbout);
    $("drawerAbout")?.addEventListener("click", openAbout);

    $("drawerTrack")?.addEventListener("click", () => {
        closeDrawer();
        openTracking();
    });

    $("trackingClose")?.addEventListener("click", closeTracking);
    $("trackSubmit")?.addEventListener("click", trackOrder);

    $("imageModalClose")?.addEventListener("click", closeImage);
    $("trackLastOrder")?.addEventListener("click", () => {
        openTracking();
    });

    $("checkoutBtn")?.addEventListener("click", checkout);
    $("loginAccount")?.addEventListener("click", loginAccount);
    $("registerAccount")?.addEventListener("click", registerAccount);
    $("logoutAccount")?.addEventListener("click", logoutAccount);
    $("saveProfile")?.addEventListener("click", saveProfile);
    $("resetAccountPassword")?.addEventListener("click", resetAccountPassword);

    $("search")?.addEventListener("input", renderProducts);

    $("carMakeFilter")?.addEventListener("change", () => {
        fillModelFilter();
        renderProducts();
    });

    $("carModelFilter")?.addEventListener("change", renderProducts);

    document.querySelectorAll("[data-filter]").forEach(button => {
        button.addEventListener("click", () => {
            activeFilter = button.dataset.filter;

            document.querySelectorAll("[data-filter]").forEach(b =>
                b.classList.toggle("active", b === button)
            );

            renderProducts();
        });
    });

    document.querySelectorAll("[data-category]").forEach(button => {
        button.addEventListener("click", () => {
            activeCategory = button.dataset.category;

            document.querySelectorAll(".drawer-link[data-category]").forEach(b =>
                b.classList.toggle("active", b === button)
            );

            closeDrawer();
            renderProducts();
            $("productsSection")?.scrollIntoView({ behavior: "smooth" });
        });
    });
}

/* تهيئة الحساب */

async function initializeAuth() {
    const { data } = await db.auth.getSession();

    currentUser = data.session?.user || null;
    updateAccountUI();

    db.auth.onAuthStateChange((_event, session) => {
        currentUser = session?.user || null;
        updateAccountUI();
    });

    if (window.location.hash.includes("type=recovery")) {
        openAccount();
        hide("accountLoggedOut");
        hide("accountLoggedIn");
        show("recoverySection");
    }

    $("saveNewPassword")?.addEventListener("click", async () => {
        const password = $("newAccountPassword").value;

        if (password.length < 6) {
            accountMessage("كلمة المرور يجب ألا تقل عن 6 أحرف.");
            return;
        }

        const { error } = await db.auth.updateUser({ password });

        if (error) {
            accountMessage(error.message);
            return;
        }

        hide("recoverySection");
        accountMessage("تم تحديث كلمة المرور بنجاح.");
        window.history.replaceState(null, "", window.location.pathname);
    });
}

/* بدء المتجر */

document.addEventListener("DOMContentLoaded", async () => {
    setupEvents();
    await initializeAuth();
    await loadProducts();
});
