import React, { useState, useEffect, useMemo } from "react";
import { Empty, Checkbox, message, Tooltip, Button, Select, Input, Modal, Dropdown } from "antd";
import { 
  FiAlertCircle, FiCopy, FiExternalLink, FiCheck, 
  FiCheckCircle, FiSearch, FiTrash2 
} from "react-icons/fi";
import { LuRefreshCw, LuShieldCheck, LuDownload, LuClock } from "react-icons/lu";
import { SiGooglesheets } from "react-icons/si";
import { BsGrid, BsListUl } from "react-icons/bs";
import { 
  useGetNeedsReviewItemsQuery, 
  useDeleteNeedsReviewItemMutation,
  useDeleteNeedsReviewBulkMutation,
  useRevalidateItemMutation, 
  useRevalidateInventoryItemsMutation,
  useSyncConnectedSheetMutation,
  useForcePassItemMutation,
  useForcePassBulkMutation,
  useGetFiltersMetaQuery,
  useGetConnectionQuery
} from "../../Redux/productApis";
import Pagination from "../../components/shared/Pagination";
import ValidationFailureModal from "../../components/needsReview/ValidationFailureModal";
import SpreadsheetSelector from "../../components/shared/SpreadsheetSelector";
import { useUI } from "../../Provider/ContextProvider";

import { getSafeAmazonUrl } from "../../utils/urlUtils";
import { url } from "../../Redux/main/server";
import { getToken } from "../../utils/session";
import { createAndPopulateGoogleSheet } from "../../utils/googleDrive";

const NeedsReview = () => {
  const { selectedSpreadsheetUrl } = useUI();
  const { data: connectionData } = useGetConnectionQuery();
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(50);
  const [filterBrand, setFilterBrand] = useState(null);
  const [filterReason, setFilterReason] = useState(null);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [selectedFailure, setSelectedFailure] = useState(null);
  const [selectedRowKeys, setSelectedRowKeys] = useState([]);
  const [selectAllMatching, setSelectAllMatching] = useState(false);
  const [view, setView] = useState(() => {
    try {
      return localStorage.getItem("needsReview:viewMode") || "grid";
    } catch (_) {
      return "grid";
    }
  });

  const handleSetView = (newView) => {
    setView(newView);
    try {
      localStorage.setItem("needsReview:viewMode", newView);
    } catch (_) {}
  };

  // Modal states for delete confirmation
  const [itemToDelete, setItemToDelete] = useState(null);
  const [isBulkDeleteOpen, setIsBulkDeleteOpen] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [createdSheetInfo, setCreatedSheetInfo] = useState(null);

  // Debounce the search input
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 400);
    return () => clearTimeout(timer);
  }, [search]);

  // Reset selection when search, filters, or sheet change
  useEffect(() => {
    setSelectedRowKeys([]);
    setSelectAllMatching(false);
  }, [debouncedSearch, filterBrand, filterReason, selectedSpreadsheetUrl]);

  const { data, isLoading } = useGetNeedsReviewItemsQuery(
    {
      page,
      limit,
      filter_brand: filterBrand,
      filter_reason: filterReason,
      search: debouncedSearch,
      spreadsheet_url: selectedSpreadsheetUrl !== "all" ? selectedSpreadsheetUrl : undefined,
    },
    { pollingInterval: 30000 }
  );
  const { data: filtersMeta } = useGetFiltersMetaQuery({
    spreadsheet_url: selectedSpreadsheetUrl !== "all" ? selectedSpreadsheetUrl : undefined,
    validation_status: "NEEDS_REVIEW"
  });
  const [revalidateItem] = useRevalidateItemMutation();
  const [revalidateInventoryItems, { isLoading: isRevalidatingBulk }] = useRevalidateInventoryItemsMutation();
  const [deleteItem, { isLoading: isDeletingSingle }] = useDeleteNeedsReviewItemMutation();
  const [deleteBulk, { isLoading: isDeletingBulk }] = useDeleteNeedsReviewBulkMutation();
  const [syncConnectedSheet, { isLoading: isSyncingSheet }] = useSyncConnectedSheetMutation();
  const [forcePassItem] = useForcePassItemMutation();
  const [forcePassBulk, { isLoading: isForcePassingBulk }] = useForcePassBulkMutation();

  const handleRevalidateItem = async (id) => {
    try {
      await revalidateItem(id).unwrap();
      message.success("Item queued for re-validation!");
    } catch (err) {
      message.error("Failed to revalidate item");
    }
  };

  const handleRevalidateBulk = async () => {
    if (!selectedRowKeys.length && !selectAllMatching) return;
    try {
      const payload = selectAllMatching
        ? {
            select_all: true,
            spreadsheet_url: selectedSpreadsheetUrl !== "all" ? selectedSpreadsheetUrl : undefined,
            filter_brand: filterBrand && filterBrand !== "all" ? filterBrand : undefined,
            filter_reason: filterReason && filterReason !== "all" ? filterReason : undefined,
            search: debouncedSearch || undefined,
          }
        : { item_ids: selectedRowKeys };
      const res = await revalidateInventoryItems(payload).unwrap();
      const count = selectAllMatching ? (data?.total || 0) : selectedRowKeys.length;
      message.success(res.message || `Started re-validation for ${count.toLocaleString()} product(s)!`);
      setSelectedRowKeys([]);
      setSelectAllMatching(false);
    } catch (err) {
      message.error(err?.data?.detail || "Failed to revalidate selected items");
    }
  };

  const handleDeleteItem = async (id) => {
    if (!id) return;
    try {
      await deleteItem(id).unwrap();
      message.success("Item deleted from Needs Review");
      setSelectedRowKeys((prev) => prev.filter((k) => k !== id));
      setItemToDelete(null);
    } catch (err) {
      message.error(err?.data?.detail || "Failed to delete item");
    }
  };

  const handleDeleteBulk = async () => {
    if (!selectedRowKeys.length && !selectAllMatching) return;
    try {
      const payload = selectAllMatching
        ? {
            select_all: true,
            spreadsheet_url: selectedSpreadsheetUrl !== "all" ? selectedSpreadsheetUrl : undefined,
            filter_brand: filterBrand && filterBrand !== "all" ? filterBrand : undefined,
            filter_reason: filterReason && filterReason !== "all" ? filterReason : undefined,
            search: debouncedSearch || undefined,
          }
        : { item_ids: selectedRowKeys };
      const res = await deleteBulk(payload).unwrap();
      const count = selectAllMatching ? (data?.total || 0) : selectedRowKeys.length;
      message.success(res.message || `Deleted ${count.toLocaleString()} product(s)`);
      setSelectedRowKeys([]);
      setSelectAllMatching(false);
      setIsBulkDeleteOpen(false);
    } catch (err) {
      message.error(err?.data?.detail || "Failed to delete selected products");
    }
  };

  const handleSyncSpreadsheet = async () => {
    try {
      const res = await syncConnectedSheet().unwrap();
      if (res.success) {
        message.success(res.message || "Spreadsheet synced! Checked for new products.");
      } else {
        message.info(res.message || "No new products found.");
      }
    } catch (err) {
      message.error("Failed to sync spreadsheet");
    }
  };

  const buildExportQuery = (format = "json") => {
    const query = new URLSearchParams();
    if (selectedRowKeys.length > 0 && !selectAllMatching) {
      // Specifically selected products on page via checkboxes
      query.append("item_ids", selectedRowKeys.join(","));
    } else {
      // Export all products belonging to selected sheet
      if (selectedSpreadsheetUrl && selectedSpreadsheetUrl !== "all") {
        query.append("spreadsheet_url", selectedSpreadsheetUrl);
      }
      if (filterBrand && filterBrand !== "all") {
        query.append("filter_brand", filterBrand);
      }
      if (filterReason && filterReason !== "all") {
        query.append("filter_reason", filterReason);
      }
      if (debouncedSearch) {
        query.append("search", debouncedSearch);
      }
    }
    query.append("format", format);
    return query;
  };

  const handleExportGoogleSheet = async () => {
    try {
      setIsDownloading(true);
      const query = buildExportQuery("json");

      const token = getToken();
      const headers = {};
      if (token) {
        headers["Authorization"] = `Bearer ${token}`;
      }

      const res = await fetch(`${url}/spreadsheet/needs-review/export?${query.toString()}`, {
        headers,
      });

      if (!res.ok) {
        throw new Error("Failed to export items from database");
      }

      const data = await res.json();
      if (!data.rows || data.rows.length === 0) {
        message.warning("No products found to export.");
        return;
      }

      const activeSheetObj = (connectionData?.connected_sheets || []).find(
        (s) => s.spreadsheet_url === selectedSpreadsheetUrl
      );
      const sheetName = activeSheetObj?.title || activeSheetObj?.name || (selectedSpreadsheetUrl !== "all" ? "Sheet" : "All Products");
      const dateStr = new Date().toISOString().slice(0, 10);
      const effectiveCount = selectAllMatching ? (data?.total || 0) : selectedRowKeys.length;
      const sheetTitle = (selectAllMatching || selectedRowKeys.length > 0)
        ? `Needs Review - Selected (${effectiveCount.toLocaleString()}) - ${dateStr}`
        : `Needs Review - ${sheetName} - ${dateStr}`;

      message.loading({
        content: `Creating Google Spreadsheet with ${data.rows.length} product(s)...`,
        key: "exporting_sheet",
        duration: 0,
      });

      const created = await createAndPopulateGoogleSheet({
        title: sheetTitle,
        headers: data.headers || ["EAN", "PRODUCT CATEGORY", "SUPPLIER LINK", "PRODUCT TITLE"],
        rows: data.rows,
      });

      setCreatedSheetInfo({
        url: created.spreadsheetUrl,
        title: sheetTitle,
        rowCount: data.rows.length,
        headers: data.headers || ["EAN", "PRODUCT CATEGORY", "SUPPLIER LINK", "PRODUCT TITLE"],
      });

      message.success({
        content: `Google Spreadsheet created with ${data.rows.length} product(s)!`,
        key: "exporting_sheet",
        duration: 3,
      });

      if (created?.spreadsheetUrl) {
        window.open(created.spreadsheetUrl, "_blank");
      }
    } catch (err) {
      console.error("Google Sheet Export error:", err);
      message.error({
        content: err?.message || "Failed to create Google Spreadsheet",
        key: "exporting_sheet",
      });
    } finally {
      setIsDownloading(false);
    }
  };

  const handleDownloadCsv = async () => {
    try {
      setIsDownloading(true);
      const query = buildExportQuery("csv");

      const token = getToken();
      const headers = {};
      if (token) {
        headers["Authorization"] = `Bearer ${token}`;
      }

      const res = await fetch(`${url}/spreadsheet/needs-review/export?${query.toString()}`, {
        headers,
      });

      if (!res.ok) {
        throw new Error("Failed to export items");
      }

      const blob = await res.blob();
      const downloadUrl = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = downloadUrl;
      const dateStr = new Date().toISOString().slice(0, 10);
      a.download = `needs_review_products_${dateStr}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(downloadUrl);

      const effectiveCount = selectAllMatching ? (data?.total || 0) : selectedRowKeys.length;
      message.success(
        effectiveCount > 0
          ? `Downloaded ${effectiveCount.toLocaleString()} selected item(s) as CSV!`
          : "Needs Review CSV downloaded successfully!"
      );
    } catch (err) {
      console.error(err);
      message.error("Failed to download CSV");
    } finally {
      setIsDownloading(false);
    }
  };

  const handleForcePassItem = async (id) => {
    try {
      await forcePassItem(id).unwrap();
      message.success("Product forcibly approved and added to catalog!");
    } catch (err) {
      message.error("Failed to approve product");
    }
  };

  const handleForcePassBulk = async () => {
    if (!selectedRowKeys.length && !selectAllMatching) return;
    try {
      const payload = selectAllMatching
        ? {
            select_all: true,
            spreadsheet_url: selectedSpreadsheetUrl !== "all" ? selectedSpreadsheetUrl : undefined,
            filter_brand: filterBrand && filterBrand !== "all" ? filterBrand : undefined,
            filter_reason: filterReason && filterReason !== "all" ? filterReason : undefined,
            search: debouncedSearch || undefined,
          }
        : { item_ids: selectedRowKeys };
      const res = await forcePassBulk(payload).unwrap();
      const count = selectAllMatching ? (data?.total || 0) : selectedRowKeys.length;
      message.success(res.message || `Forcibly approved ${count.toLocaleString()} product(s)!`);
      setSelectedRowKeys([]);
      setSelectAllMatching(false);
    } catch (err) {
      message.error("Failed to approve selected products");
    }
  };

  const handleCopy = async (text) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(String(text));
    } catch {
      // Unavailable over plain HTTP (e.g. reaching the dashboard on a LAN IP).
      const ta = document.createElement("textarea");
      ta.value = String(text);
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand("copy");
      } catch {
        message.error("Could not copy");
        return;
      } finally {
        document.body.removeChild(ta);
      }
    }
    message.success(`Copied: ${text}`);
  };

  const getTitle = (r) =>
    r["PRODUCT TITLE"] || r["Product Title"] || r["product title"] ||
    r.TITLE || r.Title || r.title || r.product_title || "No title";

  const CHECK_LABELS = {
    valid_supplier_link: "Invalid Link",
    brand_blacklist: "Blacklisted Brand",
    bolcom_duplicate_ean: "Duplicate EAN",
    bolcom_duplicate_brand: "Duplicate Brand",
    amazon_low_rating: "Low Rating",
    amazon_in_stock: "Out of Stock",
  };

  const formatReason = (text) => {
    if (!text) return "Validation failed";
    if (text.includes("Supplier Link") || text.includes("Amazon URL") || text.includes("supplier link") || text.includes("Invalid link") || text.includes("invalid link")) return "Invalid Amazon Link";
    if (text.includes("Blacklisted Brand") || text.includes("blacklist") || text.includes("Blacklist")) return text;
    if (text.includes("Rating") || text.includes("3.5")) return text;
    if (text.includes("EAN")) return "EAN already listed";
    if (text.includes("Brand")) return "Brand already listed";
    if (text.includes("stock") || text.includes("Stock")) return "Out of stock on Amazon";
    if (text.includes("API call failed") || text.includes("credentials")) return "Bol connection error";
    if (text.includes("Tavily") || text.includes("search")) return "Search service error";
    return text;
  };

  const failingChecks = (r) =>
    Object.entries(r.validation_checks || {}).filter(([, v]) => v !== "pass");

  const toggleRow = (id, checked) => {
    if (selectAllMatching) {
      setSelectAllMatching(false);
      setSelectedRowKeys(items.map((i) => i._id).filter((k) => k !== id));
    } else {
      setSelectedRowKeys((prev) => (checked ? [...prev, id] : prev.filter((k) => k !== id)));
    }
  };

  /** Icon-only row actions. Text labels cost a third of the row width. */
  const RowActions = ({ record }) => {
    if (record.validation_status === "PROCESSING") {
      return (
        <span className="flex items-center gap-1 text-[10px] font-medium text-gray-400 uppercase tracking-wide">
          <LuRefreshCw className="animate-spin" size={11} /> Processing
        </span>
      );
    }
    return (
      <div className="flex items-center gap-1">
        <Tooltip title="Re-validate">
          <button
            onClick={(e) => { e.stopPropagation(); handleRevalidateItem(record._id); }}
            aria-label="Re-validate"
            className="w-7 h-7 rounded border border-gray-200 text-gray-400 hover:text-gray-900 hover:bg-gray-50 flex items-center justify-center transition-colors"
          >
            <LuRefreshCw size={12} />
          </button>
        </Tooltip>
        <Tooltip title="Approve & move to catalog">
          <button
            onClick={(e) => { e.stopPropagation(); handleForcePassItem(record._id); }}
            aria-label="Approve and move to catalog"
            className="w-7 h-7 rounded border border-gray-300 text-gray-700 hover:bg-gray-900 hover:text-white hover:border-gray-900 flex items-center justify-center transition-colors"
          >
            <FiCheck size={13} />
          </button>
        </Tooltip>
        <Tooltip title="Remove from Needs Review">
          <button
            onClick={(e) => { e.stopPropagation(); setItemToDelete(record); }}
            aria-label="Remove from Needs Review"
            className="w-7 h-7 rounded border border-gray-200 text-gray-400 hover:text-red-600 hover:border-red-200 hover:bg-red-50 flex items-center justify-center transition-colors"
          >
            <FiTrash2 size={12} />
          </button>
        </Tooltip>
      </div>
    );
  };

  const formatReviewTime = (dateStr) => {
    if (!dateStr) return null;
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return null;
    const now = new Date();
    const diffSec = Math.floor((now - d) / 1000);
    if (diffSec < 60) return "Just now";
    if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
    if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
    if (diffSec < 86400 * 2) return "Yesterday";
    if (diffSec < 86400 * 7) return `${Math.floor(diffSec / 86400)}d ago`;
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  };

  /** Small neutral chip per failing check; click opens the failure detail. */
  const CheckChips = ({ record, className = "" }) => (
    <div className={`flex flex-wrap items-center gap-1 ${className}`}>
      {failingChecks(record).map(([key, val]) => (
        <button
          key={key}
          onClick={(e) => { e.stopPropagation(); setSelectedFailure({ record, checkKey: key }); }}
          title="View failure details"
          className={`px-1.5 py-0.5 rounded border text-[9px] font-semibold transition-colors ${
            val === "fail"
              ? "border-red-200 text-red-600 hover:bg-red-50"
              : "border-amber-200 text-amber-700 hover:bg-amber-50"
          }`}
        >
          {CHECK_LABELS[key] || key}
        </button>
      ))}

      {record.needs_review_at && (
        <Tooltip title={`Moved to Needs Review: ${new Date(record.needs_review_at).toLocaleString()}`}>
          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-gray-200 bg-gray-50/80 text-gray-500 text-[9px] font-medium tracking-tight">
            <LuClock size={10} className="text-gray-400 shrink-0" />
            {formatReviewTime(record.needs_review_at)}
          </span>
        </Tooltip>
      )}
    </div>
  );

  const rawItems = data?.items || [];

  const items = useMemo(() => {
    let result = [...rawItems];

    // 1. Instant client-side search across title, ASIN, EAN, Brand
    if (search && search.trim()) {
      const q = search.trim().toLowerCase();
      result = result.filter((item) => {
        const title = (getTitle(item) || "").toLowerCase();
        const asin = (item.asin || "").toLowerCase();
        const ean = String(item.ean || item.EAN || "").toLowerCase();
        const brand = (item.product_brand || item.brand || "").toLowerCase();
        return title.includes(q) || asin.includes(q) || ean.includes(q) || brand.includes(q);
      });
    }

    // 2. Instant client-side brand filter
    if (filterBrand && filterBrand !== "all") {
      const fb = filterBrand.trim().toLowerCase();
      result = result.filter((item) => {
        const brand = (item.product_brand || item.brand || "").toLowerCase();
        const title = (getTitle(item) || "").toLowerCase();
        return brand === fb || title.startsWith(fb);
      });
    }

    // 3. Instant client-side reason filter
    if (filterReason && filterReason !== "all") {
      const fr = filterReason.trim().toLowerCase();
      result = result.filter((item) => {
        const reasons = (item.validation_reasons || []).join(" ").toLowerCase();
        const checks = Object.entries(item.validation_checks || {})
          .filter(([, v]) => v === "fail")
          .map(([k]) => k.toLowerCase())
          .join(" ");
        if (fr.includes("stock")) return reasons.includes("stock") || checks.includes("in_stock");
        if (fr.includes("ean")) return reasons.includes("ean") || checks.includes("duplicate_ean");
        if (fr.includes("brand")) return reasons.includes("brand") || checks.includes("duplicate_brand") || checks.includes("blacklist");
        if (fr.includes("delivery") || fr.includes("8 day")) return reasons.includes("delivery") || checks.includes("delivery_time") || reasons.includes("8 day");
        if (fr.includes("invalid") || fr.includes("link")) return reasons.includes("link") || checks.includes("valid_supplier_link") || item.validation_status === "INVALID_LINK";
        return reasons.includes(fr);
      });
    }

    return result.sort(
      (a, b) => new Date(b.created_at || b.updated_at || 0) - new Date(a.created_at || a.updated_at || 0)
    );
  }, [rawItems, search, filterBrand, filterReason]);

  const totalPages = data?.total_pages || 0;
  const totalItems = data?.total || 0;

  const isAllPageSelected = items.length > 0 && selectedRowKeys.length === items.length;
  const isHeaderChecked = selectAllMatching || isAllPageSelected;
  const isHeaderIndeterminate = !selectAllMatching && selectedRowKeys.length > 0 && selectedRowKeys.length < items.length;

  const handleHeaderSelectAll = () => {
    if (items.length === 0) return;

    if (selectAllMatching) {
      // 3rd click: Deselect all
      setSelectedRowKeys([]);
      setSelectAllMatching(false);
    } else if (selectedRowKeys.length === items.length) {
      // 2nd click: If all on page already selected, select all matching products across all pages
      if (totalItems > items.length) {
        setSelectAllMatching(true);
        message.info({
          content: `Selected all ${totalItems.toLocaleString()} products in Needs Review`,
          key: "select_all_alert",
          duration: 3,
        });
      } else {
        setSelectedRowKeys([]);
        setSelectAllMatching(false);
      }
    } else {
      // 1st click: Select all items on this page
      setSelectedRowKeys(items.map((i) => i._id));
      setSelectAllMatching(false);
    }
  };

  const getHeaderTooltip = () => {
    if (selectAllMatching) {
      return `All ${totalItems.toLocaleString()} products selected across all pages. Click to deselect all.`;
    }
    if (isAllPageSelected && totalItems > items.length) {
      return `All ${items.length} products on this page selected. Click again to select all ${totalItems.toLocaleString()} products.`;
    }
    return `Select all ${items.length} products on this page`;
  };

  const brandOptions = useMemo(() => {
    const brandsSet = new Set();
    (rawItems || []).forEach((item) => {
      const b = item.product_brand || item.brand;
      if (b && typeof b === "string" && b.trim()) {
        brandsSet.add(b.trim());
      }
    });
    (filtersMeta?.brands || []).forEach((b) => {
      if (b && typeof b === "string" && b.trim()) {
        brandsSet.add(b.trim());
      }
    });
    const sorted = Array.from(brandsSet).sort((a, b) => a.localeCompare(b));
    return [
      { value: "all", label: "All Brands" },
      ...sorted.map((b) => ({ value: b, label: b }))
    ];
  }, [rawItems, filtersMeta?.brands]);

  const hasSelection = selectAllMatching || selectedRowKeys.length > 0;
  const selectedCountDisplay = selectAllMatching ? totalItems : selectedRowKeys.length;

  return (
    <div className="bg-gray-50/50 flex-grow min-h-screen pb-24 relative">
      <div className="bg-white rounded-lg p-4 card-shadow">
        {/* Header — same shape as Inventory Catalog */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5 pb-4 border-b border-gray-100">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded border border-gray-200 bg-gray-50 flex items-center justify-center text-gray-500 shrink-0">
              <FiAlertCircle size={16} />
            </div>
            <div className="leading-none">
              <h2 className="text-[22px] font-semibold text-gray-900 tracking-tight tabular-nums">
                {totalItems.toLocaleString()}
                <span className="text-[13px] font-medium text-gray-400 ml-1.5">
                  Needs Review
                </span>
              </h2>
              <p className="text-[11px] text-gray-400 mt-1">
                Products held back by a validation check
              </p>
            </div>
          </div>


          <div className="flex items-center gap-2 flex-wrap">
            <SpreadsheetSelector onSelectChange={() => setPage(1)} />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              prefix={<FiSearch className="text-gray-400 mr-1" />}
              placeholder="Search EAN, title or ASIN"
              allowClear
              className="h-9 w-full sm:w-56"
            />

            <button
              onClick={handleSyncSpreadsheet}
              disabled={isSyncingSheet}
              title="Sync from spreadsheet"
              className="w-9 h-9 rounded border border-gray-200 flex items-center justify-center text-gray-500 hover:text-gray-900 hover:bg-gray-50 disabled:opacity-50 transition-colors cursor-pointer"
            >
              <LuRefreshCw size={16} className={isSyncingSheet ? "animate-spin" : ""} />
            </button>

            <Dropdown
              menu={{
                items: [
                  {
                    key: "google_sheet",
                    icon: <SiGooglesheets className="text-emerald-600" size={15} />,
                    label: hasSelection
                      ? `Create Google Sheet (${selectedCountDisplay.toLocaleString()} selected)`
                      : "Create Google Sheet (All items)",
                    onClick: handleExportGoogleSheet,
                  },
                  {
                    key: "csv",
                    icon: <LuDownload size={15} className="text-gray-500" />,
                    label: hasSelection
                      ? `Download CSV (${selectedCountDisplay.toLocaleString()} selected)`
                      : "Download CSV (All items)",
                    onClick: handleDownloadCsv,
                  },
                ],
              }}
              placement="bottomRight"
            >
              <button
                onClick={handleExportGoogleSheet}
                disabled={isDownloading}
                title={
                  hasSelection
                    ? `Create Google Spreadsheet with ${selectedCountDisplay.toLocaleString()} selected item(s)`
                    : "Create Google Spreadsheet with all Needs Review items"
                }
                className="h-9 px-3 rounded border border-gray-200 flex items-center justify-center gap-1.5 text-gray-700 hover:text-emerald-700 hover:border-emerald-300 hover:bg-emerald-50/50 disabled:opacity-50 transition-colors cursor-pointer text-xs font-semibold"
              >
                {isDownloading ? (
                  <LuRefreshCw size={14} className="animate-spin text-emerald-600" />
                ) : (
                  <SiGooglesheets size={15} className="text-emerald-600" />
                )}
                <span>Google Sheet</span>
              </button>
            </Dropdown>

            <Select
              value={filterBrand || "all"}
              showSearch
              filterOption={(input, option) =>
                (option?.label ?? "").toLowerCase().includes(input.toLowerCase())
              }
              onChange={(val) => { setFilterBrand(val === "all" ? null : val); setPage(1); }}
              className="w-40 h-9 custom-select"
              options={brandOptions}
            />

            <Select
              value={filterReason || "all"}
              onChange={(val) => { setFilterReason(val === "all" ? null : val); setPage(1); }}
              className="w-44 h-9 custom-select"
              options={[
                { value: "all", label: "All reasons" },
                { value: "Invalid or Missing Supplier Link", label: "Invalid Amazon Link" },
                { value: "Out of stock on Amazon", label: "Out of Stock" },
                { value: "Long Delivery Time", label: "Long Delivery (> 8 days)" },
                { value: "Blacklisted Brand", label: "Blacklisted Brand" },
                { value: "Already on bol.com (EAN)", label: "Duplicate EAN" },
                { value: "Already on bol.com (Brand)", label: "Duplicate Brand" },
                { value: "Bol Connection Error", label: "Bol Connection Error" },
                { value: "search error", label: "Search Service Error" },
              ]}
            />

            <div className="flex bg-gray-100 rounded p-0.5">
              <button
                onClick={() => handleSetView("grid")}
                className={`w-8 h-8 rounded flex items-center justify-center transition-colors ${view === "grid" ? "bg-white text-gray-900 shadow-sm" : "text-gray-400 hover:text-gray-700"}`}
              >
                <BsGrid size={15} />
              </button>
              <button
                onClick={() => handleSetView("list")}
                className={`w-8 h-8 rounded flex items-center justify-center transition-colors ${view === "list" ? "bg-white text-gray-900 shadow-sm" : "text-gray-400 hover:text-gray-700"}`}
              >
                <BsListUl size={16} />
              </button>
            </div>
          </div>
        </div>

        {isLoading ? (
          <div className={view === "grid"
            ? "grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 gap-3"
            : "space-y-2"}>
            {Array.from({ length: view === "grid" ? 12 : 8 }).map((_, i) => (
              <div key={i} className={`bg-gray-100 rounded animate-pulse ${view === "grid" ? "h-64" : "h-14"}`} />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="py-16">
            <Empty description="No products need review right now." />
          </div>
        ) : view === "grid" ? (
          /* Grid view */
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 gap-3">
              {items.map((record) => {
                const ean = record.EAN || record.ean;
                const code = ean || record.asin;
                const safeUrl = getSafeAmazonUrl(record.supplier_link, record.asin, record.country);
                const checked = selectAllMatching || selectedRowKeys.includes(record._id);
                return (
                  <div
                    key={record._id}
                    className="bg-white rounded-md border border-gray-200 p-2.5 hover:border-gray-400 transition-colors flex flex-col"
                  >
                    <div className="bg-gray-50 rounded h-24 flex items-center justify-center mb-2 overflow-hidden relative w-full">
                      <div className="absolute top-1.5 left-1.5 z-20" onClick={(e) => e.stopPropagation()}>
                        <Checkbox
                          checked={checked}
                          onChange={(e) => toggleRow(record._id, e.target.checked)}
                          className="bg-white/90 rounded backdrop-blur-sm"
                        />
                      </div>
                      {record.product_photo ? (
                        <img src={record.product_photo} alt={getTitle(record)} className="h-[86%] w-[86%] object-contain" />
                      ) : (
                        <span className="text-gray-300 text-xs">No image</span>
                      )}
                    </div>

                    <p className="text-[12px] font-medium text-gray-900 line-clamp-2 leading-snug mb-1 min-h-[2.2em]">
                      {getTitle(record)}
                    </p>

                    {record.product_brand && (
                      <div className="mb-1.5">
                        <span className="inline-flex px-1.5 py-0.5 border border-gray-200 text-gray-600 rounded text-[9px] font-semibold uppercase tracking-wide truncate max-w-full">
                          {record.product_brand}
                        </span>
                      </div>
                    )}

                    <CheckChips record={record} className="mb-1.5" />

                    {(record.validation_reasons || []).slice(0, 1).map((reason, i) => (
                      <button
                        key={i}
                        onClick={() => setSelectedFailure({ record, checkKey: null })}
                        className="text-left text-[10px] text-gray-500 hover:text-gray-900 line-clamp-2 mb-1.5 transition-colors"
                      >
                        {formatReason(reason)}
                      </button>
                    ))}

                    <div className="flex items-center justify-between gap-1 mt-auto pt-2 border-t border-gray-100">
                      {code ? (
                        <button
                          onClick={() => handleCopy(code)}
                          title={`Copy ${ean ? "EAN" : "ASIN"}`}
                          className="flex items-center gap-1 px-1 py-0.5 rounded group/copy border border-gray-200 hover:border-gray-400 hover:bg-gray-50 transition-colors"
                        >
                          <span className="text-[9px] font-semibold text-gray-400">{ean ? "EAN" : "ASIN"}</span>
                          <span className="text-[10px] text-gray-700 font-mono truncate max-w-[70px]">{code}</span>
                          <FiCopy size={9} className="text-gray-300 group-hover/copy:text-gray-900 transition-colors" />
                        </button>
                      ) : <span />}
                      {safeUrl && (
                        <a
                          href={safeUrl}
                          target="_blank"
                          rel="noreferrer"
                          title="View on Amazon"
                          className="text-gray-300 hover:text-gray-900 transition-colors"
                        >
                          <FiExternalLink size={11} />
                        </a>
                      )}
                    </div>

                    <div className="flex justify-end mt-1.5">
                      <RowActions record={record} />
                    </div>
                  </div>
                );
              })}
            </div>
        ) : (
          /* List view */
          <div className="overflow-x-auto thin-scrollbar">
            <table className="w-full min-w-[820px] text-sm">
              <thead>
                <tr className="border-b border-gray-200 text-gray-400">
                  <th className="py-2 px-2 w-8">
                    <Checkbox
                      checked={isHeaderChecked}
                      indeterminate={isHeaderIndeterminate}
                      onChange={handleHeaderSelectAll}
                    />
                  </th>
                  <th className="py-2 px-2 w-12" />
                  <th className="py-2 px-2 text-left text-[10px] font-semibold uppercase tracking-wider">Product</th>
                  <th className="py-2 px-2 text-left text-[10px] font-semibold uppercase tracking-wider w-40">EAN</th>
                  <th className="py-2 px-2 text-left text-[10px] font-semibold uppercase tracking-wider w-40">Failing checks</th>
                  <th className="py-2 px-2 text-left text-[10px] font-semibold uppercase tracking-wider">Reason</th>
                  <th className="py-2 px-2 text-right text-[10px] font-semibold uppercase tracking-wider w-28">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {items.map((record) => {
                  const ean = record.EAN || record.ean;
                  const safeUrl = getSafeAmazonUrl(record.supplier_link, record.asin, record.country);
                  return (
                    <tr key={record._id} className="hover:bg-gray-50 transition-colors">
                      <td className="py-2 px-2">
                        <Checkbox
                          checked={selectAllMatching || selectedRowKeys.includes(record._id)}
                          onChange={(e) => toggleRow(record._id, e.target.checked)}
                        />
                      </td>

                      <td className="py-2 px-2">
                        {record.product_photo ? (
                          <img
                            src={record.product_photo}
                            alt={getTitle(record)}
                            className="w-9 h-9 object-contain rounded border border-gray-200 bg-white"
                          />
                        ) : (
                          <div className="w-9 h-9 rounded border border-gray-200 bg-gray-50 flex items-center justify-center text-gray-300 text-[9px]">—</div>
                        )}
                      </td>

                      <td className="py-2 px-2">
                        <p className="text-[12px] font-medium text-gray-900 line-clamp-1">{getTitle(record)}</p>
                        <div className="flex items-center gap-2 mt-0.5">
                          {record.product_brand && (
                            <span className="text-[10px] font-semibold text-gray-400 uppercase tracking-wide truncate max-w-[120px]">
                              {record.product_brand}
                            </span>
                          )}
                          {safeUrl && (
                            <a
                              href={safeUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-[10px] text-gray-400 hover:text-gray-900 transition-colors"
                            >
                              Source <FiExternalLink size={9} />
                            </a>
                          )}
                        </div>
                      </td>

                      <td className="py-2 px-2 text-gray-600">
                        {ean ? (
                          <button
                            onClick={() => handleCopy(ean)}
                            title="Copy EAN"
                            className="group/copy inline-flex items-center gap-1.5 text-[11px] font-mono hover:text-gray-900 transition-colors"
                          >
                            {ean}
                            <FiCopy size={10} className="text-gray-300 group-hover/copy:text-gray-900 transition-colors" />
                          </button>
                        ) : (
                          <span className="text-gray-300">—</span>
                        )}
                      </td>

                      <td className="py-2 px-2">
                        <CheckChips record={record} />
                      </td>

                      <td className="py-2 px-2">
                        {(record.validation_reasons || []).map((reason, i) => (
                          <button
                            key={i}
                            onClick={() => setSelectedFailure({ record, checkKey: null })}
                            className="block text-left text-[11px] text-gray-500 hover:text-gray-900 transition-colors"
                          >
                            {formatReason(reason)}
                          </button>
                        ))}
                      </td>

                      <td className="py-2 px-2">
                        <div className="flex justify-end">
                          <RowActions record={record} />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {totalItems > 0 && (
          <div className="mt-5 pt-4 border-t border-gray-100">
            <Pagination
              current={page}
              total={totalPages}
              pageSize={limit}
              onChange={setPage}
              onPageSizeChange={setLimit}
              totalItems={totalItems}
            />
          </div>
        )}
      </div>

      {/* Sticky Bulk Action Bar (bottom-middle floating) */}
      {(selectedRowKeys.length > 0 || selectAllMatching) && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 bg-white px-4 py-2.5 rounded-md shadow-lg border border-gray-200 flex items-center gap-4 z-50 animate-fade-in-up">
          <div className="flex items-center gap-2">
            <div className={`h-6 px-2 rounded ${selectAllMatching ? "bg-emerald-700" : "bg-gray-900"} text-white flex items-center justify-center font-semibold text-[11px] tabular-nums`}>
              {(selectAllMatching ? totalItems : selectedRowKeys.length).toLocaleString()}
            </div>
            <div
              onClick={handleHeaderSelectAll}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-gray-50 border border-gray-200 hover:bg-gray-100 transition-colors cursor-pointer text-xs font-medium text-gray-700 select-none"
            >
              <Checkbox
                checked={isHeaderChecked}
                indeterminate={isHeaderIndeterminate}
                onChange={(e) => {
                  e.stopPropagation();
                  handleHeaderSelectAll();
                }}
              />
              <span>
                {selectAllMatching
                  ? "All selected"
                  : isAllPageSelected && totalItems > items.length
                  ? "Select all"
                  : "Select page"}
              </span>
            </div>
          </div>
          <div className="h-5 w-px bg-gray-200"></div>
          <div className="flex items-center gap-1.5">
            <Button
              onClick={() => { setSelectedRowKeys([]); setSelectAllMatching(false); }}
              type="text"
              className="text-gray-500 hover:text-gray-800 cursor-pointer"
            >
              Cancel
            </Button>
            <Button
              type="default"
              disabled={isRevalidatingBulk}
              className="border-gray-200 text-gray-700 hover:text-black font-medium h-8 px-3 text-xs flex items-center gap-1.5 cursor-pointer"
              onClick={handleRevalidateBulk}
            >
              {isRevalidatingBulk ? (
                <LuRefreshCw className="animate-spin" size={13} />
              ) : (
                <LuShieldCheck size={13} />
              )}
              Re-validate ({(selectAllMatching ? totalItems : selectedRowKeys.length).toLocaleString()})
            </Button>
            <Button
              type="primary"
              loading={isForcePassingBulk}
              className="bg-gray-900 hover:bg-gray-700 h-8 px-3 text-xs font-medium border-0 flex items-center gap-1.5 cursor-pointer text-white"
              onClick={handleForcePassBulk}
            >
              <FiCheckCircle size={13} />
              Approve ({(selectAllMatching ? totalItems : selectedRowKeys.length).toLocaleString()})
            </Button>
            <Button
              danger
              onClick={() => setIsBulkDeleteOpen(true)}
              className="h-8 px-3 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
            >
              <FiTrash2 size={13} />
              Delete ({(selectAllMatching ? totalItems : selectedRowKeys.length).toLocaleString()})
            </Button>
            <Dropdown
              menu={{
                items: [
                  {
                    key: "google_sheet",
                    icon: <SiGooglesheets className="text-emerald-600" size={14} />,
                    label: `Google Spreadsheet (${(selectAllMatching ? totalItems : selectedRowKeys.length).toLocaleString()})`,
                    onClick: handleExportGoogleSheet,
                  },
                  {
                    key: "csv",
                    icon: <LuDownload size={14} />,
                    label: `Download CSV (${(selectAllMatching ? totalItems : selectedRowKeys.length).toLocaleString()})`,
                    onClick: handleDownloadCsv,
                  },
                ],
              }}
              placement="topRight"
            >
              <Button
                className="h-8 px-3 text-xs font-medium border-emerald-300 text-emerald-700 hover:bg-emerald-50 flex items-center gap-1.5 cursor-pointer bg-white shadow-sm"
                loading={isDownloading}
                onClick={handleExportGoogleSheet}
              >
                <SiGooglesheets className="text-emerald-600" size={14} />
                Google Sheet ({(selectAllMatching ? totalItems : selectedRowKeys.length).toLocaleString()})
              </Button>
            </Dropdown>
          </div>
        </div>
      )}

      <ValidationFailureModal
          open={!!selectedFailure}
          onClose={() => setSelectedFailure(null)}
          record={selectedFailure?.record}
          checkKey={selectedFailure?.checkKey}
        />

        {/* Single Delete Confirmation Modal */}
        <Modal
          open={!!itemToDelete}
          onCancel={() => setItemToDelete(null)}
          footer={null}
          centered
          width={420}
          className="rounded-md overflow-hidden"
        >
          <div className="p-4 text-center">
            <div className="w-10 h-10 rounded border border-red-200 text-red-600 flex items-center justify-center mx-auto mb-3">
              <FiTrash2 size={18} />
            </div>
            <h3 className="text-sm font-semibold text-gray-900 mb-1">Delete Product</h3>
            <p className="text-gray-500 text-xs mb-5 leading-relaxed">
              Are you sure you want to delete <span className="font-semibold text-gray-800">"{itemToDelete?.TITLE || itemToDelete?.Title || itemToDelete?.title || itemToDelete?.product_title || itemToDelete?.asin || "this product"}"</span> from Needs Review? This action cannot be undone.
            </p>
            <div className="flex items-center justify-center gap-3">
              <Button
                className="h-9 px-4 rounded border-gray-200 text-gray-700 text-xs font-medium cursor-pointer"
                onClick={() => setItemToDelete(null)}
              >
                Cancel
              </Button>
              <Button
                danger
                type="primary"
                loading={isDeletingSingle}
                className="h-9 px-4 rounded text-xs font-medium bg-red-600 hover:bg-red-700 border-0 cursor-pointer"
                onClick={() => handleDeleteItem(itemToDelete?._id)}
              >
                Delete Product
              </Button>
            </div>
          </div>
        </Modal>

        {/* Bulk Delete Confirmation Modal */}
        <Modal
          open={isBulkDeleteOpen}
          onCancel={() => setIsBulkDeleteOpen(false)}
          footer={null}
          centered
          width={420}
          className="rounded-md overflow-hidden"
        >
          <div className="p-4 text-center">
            <div className="w-10 h-10 rounded border border-red-200 text-red-600 flex items-center justify-center mx-auto mb-3">
              <FiTrash2 size={18} />
            </div>
            <h3 className="text-sm font-semibold text-gray-900 mb-1">Delete Selected Products</h3>
            <p className="text-gray-500 text-xs mb-5 leading-relaxed">
              Are you sure you want to delete <strong className="text-gray-900 font-bold">{(selectAllMatching ? totalItems : selectedRowKeys.length).toLocaleString()}</strong> selected product(s) from Needs Review? This action cannot be undone.
            </p>
            <div className="flex items-center justify-center gap-3">
              <Button
                className="h-9 px-4 rounded border-gray-200 text-gray-700 text-xs font-medium cursor-pointer"
                onClick={() => setIsBulkDeleteOpen(false)}
              >
                Cancel
              </Button>
              <Button
                danger
                type="primary"
                loading={isDeletingBulk}
                className="h-9 px-4 rounded text-xs font-medium bg-red-600 hover:bg-red-700 border-0 cursor-pointer"
                onClick={handleDeleteBulk}
              >
                Delete Selected ({(selectAllMatching ? totalItems : selectedRowKeys.length).toLocaleString()})
              </Button>
            </div>
          </div>
        </Modal>

        {/* Google Spreadsheet Link Modal */}
        <Modal
          open={!!createdSheetInfo}
          onCancel={() => setCreatedSheetInfo(null)}
          footer={null}
          centered
          width={500}
          className="rounded-xl overflow-hidden"
        >
          <div className="p-4 text-center">
            <div className="w-12 h-12 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center mx-auto mb-3">
              <SiGooglesheets size={24} />
            </div>
            <h3 className="text-base font-semibold text-gray-900 mb-1">
              Google Spreadsheet Ready!
            </h3>
            <p className="text-xs text-gray-500 mb-4 leading-relaxed">
              Successfully stored <span className="font-semibold text-gray-800">{createdSheetInfo?.rowCount?.toLocaleString()} product(s)</span> in your Google Spreadsheet with headers:
              <br />
              <span className="font-mono text-[11px] text-gray-600 bg-gray-100 px-2 py-0.5 rounded mt-1 inline-block">
                [EAN, PRODUCT CATEGORY, SUPPLIER LINK, PRODUCT TITLE]
              </span>
            </p>

            <div className="flex items-center gap-2 p-2 bg-gray-50 border border-gray-200 rounded-lg mb-4 text-left">
              <input
                type="text"
                readOnly
                value={createdSheetInfo?.url || ""}
                className="bg-transparent border-0 text-xs text-gray-700 flex-1 outline-none font-mono truncate"
              />
              <Button
                size="small"
                icon={<FiCopy size={13} />}
                onClick={() => {
                  navigator.clipboard.writeText(createdSheetInfo?.url || "");
                  message.success("Spreadsheet link copied to clipboard!");
                }}
              >
                Copy
              </Button>
            </div>

            <div className="flex items-center justify-center gap-3">
              <Button
                className="h-9 px-4 text-xs font-medium"
                onClick={() => setCreatedSheetInfo(null)}
              >
                Close
              </Button>
              <Button
                type="primary"
                className="h-9 px-5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 flex items-center gap-1.5"
                onClick={() => {
                  window.open(createdSheetInfo?.url, "_blank");
                }}
              >
                <FiExternalLink size={14} />
                Open Google Spreadsheet
              </Button>
            </div>
          </div>
        </Modal>
      </div>
    );
};

export default NeedsReview;
