const feedForm = document.querySelector("#feed-form");
const feedEntryForm = document.querySelector("#feed-entry-form");
const feedUrlInput = document.querySelector("#feed-url-input");
const addDefaultButton = document.querySelector("#add-default-button");
const clearFeedsButton = document.querySelector("#clear-feeds-button");
const chipList = document.querySelector("#feed-chip-list");
const refreshButton = document.querySelector("#refresh-button");
const feedList = document.querySelector("#feed-list");
const statusBox = document.querySelector("#status-box");
const sourceCount = document.querySelector("#source-count");
const itemCount = document.querySelector("#item-count");
const updatedAt = document.querySelector("#updated-at");
const itemTemplate = document.querySelector("#feed-item-template");
const chipTemplate = document.querySelector("#feed-chip-template");

const STORAGE_KEY = "rss-feed-urls";
let currentUrls = [];

function formatLocalDate(value) {
  if (!value) return "-";

  const date = new Date(value);
  return new Intl.DateTimeFormat("tr-TR", {
    dateStyle: "medium",
    timeStyle: "short"
  }).format(date);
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

function normalizeUrl(url) {
  return (url || "").trim();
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

    link.href = item.link || item.source_url || "#";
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

addDefaultButton.addEventListener("click", async () => {
  const defaults = await loadDefaultFeeds();
  setCurrentUrls([...currentUrls, ...defaults]);
  clearStatus();
});

feedForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  await refreshFeed(currentUrls);
});

async function bootstrap() {
  renderEmpty("Ilk haberler yukleniyor...");
  const urls = await loadDefaultFeeds();
  setCurrentUrls(urls);
  await refreshFeed(currentUrls);
}

bootstrap();
