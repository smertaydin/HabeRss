const feedForm = document.querySelector("#feed-form");
const feedEntryForm = document.querySelector("#feed-entry-form");
const feedUrlInput = document.querySelector("#feed-url-input");
const clearFeedsButton = document.querySelector("#clear-feeds-button");
const chipList = document.querySelector("#feed-chip-list");
const refreshButton = document.querySelector("#refresh-button");
const feedList = document.querySelector("#feed-list");
const statusBox = document.querySelector("#status-box");
const sourceCount = document.querySelector("#source-count");
const itemCount = document.querySelector("#item-count");
const updatedAt = document.querySelector("#updated-at");
const currencyList = document.querySelector("#currency-list");
const currencyDate = document.querySelector("#currency-date");
const itemTemplate = document.querySelector("#feed-item-template");
const chipTemplate = document.querySelector("#feed-chip-template");
const articlePreview = document.querySelector("#article-preview");
const previewFrame = document.querySelector("#preview-frame");
const previewReader = document.querySelector("#preview-reader");
const previewLoading = document.querySelector("#preview-loading");
const previewTitle = document.querySelector("#preview-title");
const previewSource = document.querySelector("#preview-source");
const previewUrl = document.querySelector("#preview-url");
const previewOpenOriginal = document.querySelector("#preview-open-original");
const previewReaderSwitch = document.querySelector("#preview-reader-switch");
const previewClose = document.querySelector("#preview-close");

const STORAGE_KEY = "rss-feed-urls";
const CURRENCY_API_URL = "https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/try.json";
const CURRENCY_ITEMS = [
  { code: "usd", icon: "https://flagcdn.com/us.svg", fallback: "$", name: "Amerikan Dolari", currency: "TRY" },
  { code: "eur", icon: "https://flagcdn.com/eu.svg", fallback: "EUR", name: "Euro", currency: "TRY" },
  { code: "gbp", icon: "https://flagcdn.com/gb.svg", fallback: "GBP", name: "Sterlin", currency: "TRY" },
  {
    code: "btc",
    icon: "https://cdn.jsdelivr.net/npm/cryptocurrency-icons@0.18.1/svg/color/btc.svg",
    fallback: "BTC",
    name: "Bitcoin",
    currency: "USD"
  }
];
let currentUrls = [];
let previewRequestId = 0;
let activePreviewItem = null;

function formatLocalDate(value) {
  if (!value) return "-";

  const date = new Date(value);
  return new Intl.DateTimeFormat("tr-TR", {
    dateStyle: "medium",
    timeStyle: "short"
  }).format(date);
}

function formatCurrencyValue(value, currency = "TRY") {
  return new Intl.NumberFormat("tr-TR", {
    style: "currency",
    currency,
    maximumFractionDigits: currency === "USD" ? 0 : 2
  }).format(value);
}

function persistUrls(urls) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(urls));
}

function showStatus(message, isError = false) {
  statusBox.hidden = false;
  statusBox.textContent = message;
  statusBox.style.color = isError ? "#ff9b9b" : "";
}

function clearStatus() {
  statusBox.hidden = true;
  statusBox.textContent = "";
  statusBox.style.color = "";
}

function renderEmpty(message) {
  feedList.innerHTML = `<div class="empty-state">${message}</div>`;
}

function renderCurrencies(rates, date) {
  currencyDate.textContent = date || "-";
  currencyList.innerHTML = "";
  const usdTryValue = rates.usd ? 1 / rates.usd : 0;

  for (const item of CURRENCY_ITEMS) {
    const rate = rates[item.code];
    const tryValue = rate ? 1 / rate : 0;
    const displayValue = item.code === "btc" && usdTryValue ? tryValue / usdTryValue : tryValue;
    const row = document.createElement("div");
    row.className = "currency-row";
    row.innerHTML = `
      <div class="currency-symbol currency-symbol-${item.code}" aria-hidden="true">
        <img src="${item.icon}" alt="" loading="lazy">
        <span>${item.fallback}</span>
      </div>
      <div class="currency-copy">
        <strong>${formatCurrencyValue(displayValue, item.currency)}</strong>
        <span>${item.name}</span>
      </div>
    `;
    const icon = row.querySelector("img");
    icon.addEventListener("error", () => {
      icon.hidden = true;
      row.querySelector(".currency-symbol").classList.add("has-fallback");
    }, { once: true });
    currencyList.appendChild(row);
  }
}

async function loadCurrencies() {
  try {
    const response = await fetch(CURRENCY_API_URL);
    if (!response.ok) {
      throw new Error("Kurlar yuklenemedi.");
    }

    const data = await response.json();
    renderCurrencies(data.try || {}, data.date);
  } catch (error) {
    currencyDate.textContent = "-";
    currencyList.innerHTML = `<div class="currency-skeleton">${error.message}</div>`;
  }
}

function normalizeUrl(url) {
  return (url || "").trim();
}

function resolveUrl(url, fallbackUrl = window.location.href) {
  try {
    return new URL(url, fallbackUrl).href;
  } catch {
    return "";
  }
}

function shouldOpenNormally(event) {
  return event.defaultPrevented
    || event.button !== 0
    || event.metaKey
    || event.ctrlKey
    || event.shiftKey
    || event.altKey;
}

function renderReaderArticle(article, fallbackItem) {
  previewReader.innerHTML = "";

  if (article.image_url) {
    const image = document.createElement("img");
    image.className = "reader-image";
    image.src = article.image_url;
    image.alt = article.title || fallbackItem.title || "";
    previewReader.appendChild(image);
  }

  const title = document.createElement("h1");
  title.textContent = article.title || fallbackItem.title || "Haber";
  previewReader.appendChild(title);

  if (article.description) {
    const description = document.createElement("p");
    description.className = "reader-description";
    description.textContent = article.description;
    previewReader.appendChild(description);
  }

  for (const paragraphText of article.content || []) {
    const paragraph = document.createElement("p");
    paragraph.textContent = paragraphText;
    previewReader.appendChild(paragraph);
  }
}

function showWebPreview(url) {
  previewReader.hidden = true;
  previewFrame.hidden = false;
  previewFrame.src = url;
  previewReaderSwitch.setAttribute("aria-checked", "false");
  previewReaderSwitch.disabled = false;
}

function setReaderSwitchLoading(isLoading) {
  previewReaderSwitch.disabled = isLoading;
}

async function openArticlePreview(item, mode = "reader") {
  const url = resolveUrl(item.link || item.source_url || "", item.source_url || window.location.href);
  if (!url) return;

  activePreviewItem = item;
  const requestId = previewRequestId + 1;
  previewRequestId = requestId;
  previewFrame.removeAttribute("src");
  previewFrame.hidden = true;
  previewReader.hidden = true;
  previewReader.innerHTML = "";
  previewLoading.hidden = false;
  previewLoading.textContent = mode === "reader" ? "Okuyucu modu hazirlaniyor..." : "Sayfa yukleniyor...";
  previewTitle.textContent = item.title || "Haber onizleme";
  previewSource.textContent = item.source || "";
  previewUrl.textContent = url;
  previewUrl.href = url;
  previewOpenOriginal.href = url;
  previewReaderSwitch.setAttribute("aria-checked", mode === "reader" ? "true" : "false");
  setReaderSwitchLoading(mode === "reader");
  articlePreview.classList.add("is-open");
  articlePreview.setAttribute("aria-hidden", "false");
  document.body.classList.add("preview-open");
  previewClose.focus();

  if (mode === "reader") {
    try {
      const response = await fetch(`/api/reader?url=${encodeURIComponent(url)}`);
      const article = await response.json();
      if (requestId !== previewRequestId) return;

      if (article.available) {
        renderReaderArticle(article, item);
        previewTitle.textContent = article.title || item.title || "Haber onizleme";
        previewReader.hidden = false;
        previewFrame.hidden = true;
        previewLoading.hidden = true;
        previewReaderSwitch.setAttribute("aria-checked", "true");
        setReaderSwitchLoading(false);
        return;
      }
    } catch (error) {
      console.warn("Okuyucu modu acilamadi:", error);
    }
  }

  if (requestId === previewRequestId) {
    previewLoading.textContent = "Sayfa yukleniyor...";
    showWebPreview(url);
  }
}

function closeArticlePreview() {
  previewRequestId += 1;
  articlePreview.classList.remove("is-open");
  articlePreview.setAttribute("aria-hidden", "true");
  document.body.classList.remove("preview-open");
  activePreviewItem = null;
  previewFrame.removeAttribute("src");
  previewFrame.hidden = true;
  previewReader.hidden = true;
  previewReader.innerHTML = "";
  previewLoading.hidden = false;
  previewLoading.textContent = "Sayfa yukleniyor...";
}

function setCurrentUrls(urls) {
  currentUrls = [...new Set(urls.map(normalizeUrl).filter(Boolean))];
  persistUrls(currentUrls);
  renderChips();
}

function renderChips() {
  chipList.innerHTML = "";

  if (!currentUrls.length) {
    chipList.innerHTML = '<div class="empty-state">Henuz aktif bir RSS kaynagi yok.</div>';
    return;
  }

  for (const url of currentUrls) {
    const fragment = chipTemplate.content.cloneNode(true);
    const label = fragment.querySelector(".feed-chip-label");
    const removeButton = fragment.querySelector(".feed-chip-remove");
    label.textContent = url;
    removeButton.dataset.url = url;
    chipList.appendChild(fragment);
  }
}

function renderItems(items) {
  if (!items.length) {
    renderEmpty("Henuz gosterilecek haber bulunamadi.");
    return;
  }

  feedList.innerHTML = "";

  for (const item of items) {
    const fragment = itemTemplate.content.cloneNode(true);
    const link = fragment.querySelector(".feed-link");
    const source = fragment.querySelector(".source-name");
    const logo = fragment.querySelector(".source-logo");
    const logoFallback = fragment.querySelector(".source-logo-fallback");
    const time = fragment.querySelector(".published-at");
    const title = fragment.querySelector(".item-title");
    const description = fragment.querySelector(".item-description");
    const image = fragment.querySelector(".item-image");
    const imagePlaceholder = fragment.querySelector(".image-placeholder");

    const itemUrl = resolveUrl(item.link || item.source_url || "", item.source_url || window.location.href);
    link.href = itemUrl || "#";
    link.target = "_blank";
    link.addEventListener("click", (event) => {
      if (shouldOpenNormally(event) || !itemUrl) return;
      event.preventDefault();
      openArticlePreview(item, "preview");
    });
    source.textContent = item.source;
    logoFallback.textContent = (item.source || "?").trim().charAt(0) || "?";
    time.textContent = formatLocalDate(item.published_at);
    title.textContent = item.title;
    description.textContent = item.description || "Aciklama bulunmuyor.";

    if (item.logo_url) {
      logo.src = item.logo_url;
      logo.alt = `${item.source} logosu`;
      logo.hidden = false;
      logoFallback.hidden = true;
      logo.addEventListener("load", () => {
        logoFallback.hidden = true;
      }, { once: true });
      logo.addEventListener("error", () => {
        logo.hidden = true;
        logoFallback.hidden = false;
      }, { once: true });
    } else {
      logo.removeAttribute("src");
      logo.alt = "";
      logo.hidden = true;
      logoFallback.hidden = false;
    }

    if (item.image_url) {
      image.src = item.image_url;
      image.alt = item.title;
      image.hidden = false;
      imagePlaceholder.hidden = true;
    } else {
      image.removeAttribute("src");
      image.alt = "";
      image.hidden = true;
      imagePlaceholder.hidden = false;
    }

    feedList.appendChild(fragment);
  }
}

async function loadDefaultFeeds() {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved) {
    try {
      const urls = JSON.parse(saved);
      if (Array.isArray(urls) && urls.length) {
        return urls;
      }
    } catch (error) {
      console.warn("Kaydedilen RSS listesi okunamadi:", error);
    }
  }

  const response = await fetch("/api/default-feeds");
  const data = await response.json();
  return data.feeds;
}

async function refreshFeed(urls) {
  if (!urls.length) {
    renderEmpty("Feed'i doldurmak icin en az bir RSS kaynagi ekle.");
    sourceCount.textContent = "0";
    itemCount.textContent = "0";
    updatedAt.textContent = "-";
    showStatus("Henuz aktif bir kaynak yok.");
    return;
  }

  refreshButton.disabled = true;
  showStatus("Feed guncelleniyor...");

  try {
    const response = await fetch("/api/aggregate", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ urls })
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || "Feed yuklenemedi.");
    }

    renderItems(data.items);
    sourceCount.textContent = String(data.sources.length);
    itemCount.textContent = String(data.items.length);
    updatedAt.textContent = formatLocalDate(data.generated_at);

    if (data.errors.length) {
      const details = data.errors
        .map((error) => `${error.url} -> ${error.message}`)
        .join("\n");
      showStatus(`Bazi kaynaklar yuklenemedi:\n${details}`, true);
    } else {
      clearStatus();
    }
  } catch (error) {
    renderEmpty("Feed yuklenirken bir sorun olustu.");
    showStatus(error.message, true);
  } finally {
    refreshButton.disabled = false;
  }
}

function addFeed(url) {
  const normalized = normalizeUrl(url);
  if (!normalized) {
    showStatus("Gecerli bir RSS adresi girmen gerekiyor.", true);
    return false;
  }

  try {
    new URL(normalized);
  } catch {
    showStatus("URL formati gecersiz gorunuyor.", true);
    return false;
  }

  if (currentUrls.includes(normalized)) {
    showStatus("Bu kaynak zaten listede.", true);
    return false;
  }

  setCurrentUrls([...currentUrls, normalized]);
  clearStatus();
  return true;
}

feedEntryForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const added = addFeed(feedUrlInput.value);
  if (added) {
    feedUrlInput.value = "";
    feedUrlInput.focus();
  }
});

chipList.addEventListener("click", (event) => {
  const target = event.target;
  if (!(target instanceof HTMLButtonElement)) return;

  const url = target.dataset.url;
  if (!url) return;

  setCurrentUrls(currentUrls.filter((item) => item !== url));
});

clearFeedsButton.addEventListener("click", () => {
  setCurrentUrls([]);
  showStatus("Kaynak listesi temizlendi.");
});

feedForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  await refreshFeed(currentUrls);
});

previewFrame.addEventListener("load", () => {
  previewLoading.hidden = true;
});

articlePreview.addEventListener("click", (event) => {
  const target = event.target;
  if (!(target instanceof HTMLElement)) return;
  if (target.hasAttribute("data-preview-close")) {
    closeArticlePreview();
  }
});

previewClose.addEventListener("click", closeArticlePreview);

previewReaderSwitch.addEventListener("click", () => {
  if (!activePreviewItem) return;

  const isReaderActive = previewReaderSwitch.getAttribute("aria-checked") === "true";
  if (isReaderActive) {
    openArticlePreview(activePreviewItem, "preview");
  } else {
    openArticlePreview(activePreviewItem, "reader");
  }
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && articlePreview.classList.contains("is-open")) {
    closeArticlePreview();
  }
});

async function bootstrap() {
  renderEmpty("Ilk haberler yukleniyor...");
  loadCurrencies();
  const urls = await loadDefaultFeeds();
  setCurrentUrls(urls);
  await refreshFeed(currentUrls);
}

bootstrap();
