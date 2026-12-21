"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  Search,
  Plus,
  Edit2,
  Trash2,
  Loader2,
  AlertCircle,
  X,
  Tag,
  Layers,
  ChevronDown,
  ChevronRight,
  FolderTree,
  RefreshCw,
} from "lucide-react";
import { toast } from "sonner";
import {
  getAdminLicenseTypes,
  updateAdminLicenseType,
  deleteAdminLicenseType,
  AdminLicenseTypeItem,
  LicenseTypeCategoryItem,
} from "@/lib/api";
import { LicenseTypeFormDialog } from "./license-type-form-dialog";

type DeleteTarget =
  | { kind: "type"; item: AdminLicenseTypeItem }
  | {
      kind: "category";
      typeItem: AdminLicenseTypeItem;
      category: LicenseTypeCategoryItem;
    };

export default function LicenseTypesPage() {
  const [licenseTypes, setLicenseTypes] = useState<AdminLicenseTypeItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  // Unified License Type + Categories Form Dialog
  const [formDialogOpen, setFormDialogOpen] = useState(false);
  const [editingType, setEditingType] = useState<AdminLicenseTypeItem | null>(
    null,
  );
  const [startWithNewCategory, setStartWithNewCategory] = useState(false);
  const [focusCategoryId, setFocusCategoryId] = useState<string | null>(null);

  // Shared Delete Confirmation Modal
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const [deleting, setDeleting] = useState(false);

  const fetchLicenseTypes = useCallback(
    async (isManual = false) => {
      if (isManual) setRefreshing(true);
      else setLoading(true);

      try {
        const res = await getAdminLicenseTypes({
          search: searchQuery.trim() || undefined,
        });
        const rawList = Array.isArray(res?.data)
          ? res.data
          : Array.isArray(res)
            ? res
            : [];
        const normalized: AdminLicenseTypeItem[] = rawList.map((item: any) => ({
          ...item,
          categories: Array.isArray(item?.categories) ? item.categories : [],
        }));
        setLicenseTypes(normalized);
      } catch (err: any) {
        console.error("Fetch license types error:", err);
        toast.error(err?.message || "Failed to load license types");
        setLicenseTypes([]);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [searchQuery],
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchLicenseTypes();
    }, 300);
    return () => clearTimeout(timer);
  }, [fetchLicenseTypes]);

  const handleOpenCreateType = useCallback(() => {
    setEditingType(null);
    setStartWithNewCategory(false);
    setFocusCategoryId(null);
    setFormDialogOpen(true);
  }, []);

  // Support URL params (?search=, ?action=create) and global search events
  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const searchParam = params.get("search");
      if (searchParam) setSearchQuery(searchParam);
      if (params.get("action") === "create") handleOpenCreateType();
    }

    const handleFilter = (e: CustomEvent<{ search?: string }>) => {
      if (e.detail?.search) setSearchQuery(e.detail.search);
    };
    const handleOpenModal = () => handleOpenCreateType();

    window.addEventListener(
      "onspot:filter-license-types",
      handleFilter as EventListener,
    );
    window.addEventListener("onspot:open-create-license-type", handleOpenModal);
    return () => {
      window.removeEventListener(
        "onspot:filter-license-types",
        handleFilter as EventListener,
      );
      window.removeEventListener(
        "onspot:open-create-license-type",
        handleOpenModal,
      );
    };
  }, [handleOpenCreateType]);

  // Backend handles ?search= filtering via /admin/license-types?search=...
  const filteredTypes = licenseTypes;

  const totalCategories = useMemo(
    () =>
      licenseTypes.reduce(
        (sum, lt) => sum + (lt.categories ? lt.categories.length : 0),
        0,
      ),
    [licenseTypes],
  );

  const typesWithCategoriesCount = useMemo(
    () =>
      licenseTypes.filter((lt) => (lt.categories || []).length > 0).length,
    [licenseTypes],
  );

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const allExpanded =
    filteredTypes.length > 0 &&
    filteredTypes.every((lt) => Boolean(expandedIds[lt.id]));

  const handleToggleExpandAll = () => {
    if (allExpanded) {
      setExpandedIds({});
    } else {
      const next: Record<string, boolean> = {};
      filteredTypes.forEach((lt) => {
        next[lt.id] = true;
      });
      setExpandedIds(next);
    }
  };

  // --- Unified Form Dialog Openers ---
  const handleOpenEditType = (item: AdminLicenseTypeItem) => {
    setEditingType(item);
    setStartWithNewCategory(false);
    setFocusCategoryId(null);
    setFormDialogOpen(true);
  };

  const handleOpenCreateCategory = (parentType: AdminLicenseTypeItem) => {
    setEditingType(parentType);
    setStartWithNewCategory(true);
    setFocusCategoryId(null);
    setExpandedIds((prev) => ({ ...prev, [parentType.id]: true }));
    setFormDialogOpen(true);
  };

  const handleOpenEditCategory = (
    parentType: AdminLicenseTypeItem,
    category: LicenseTypeCategoryItem,
  ) => {
    setEditingType(parentType);
    setStartWithNewCategory(false);
    setFocusCategoryId(category.id);
    setFormDialogOpen(true);
  };

  // --- Delete Handler ---
  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      if (deleteTarget.kind === "type") {
        await deleteAdminLicenseType(deleteTarget.item.id);
        toast.success("License type deleted successfully");
      } else {
        const nextCategories = (deleteTarget.typeItem.categories || [])
          .filter((c) => c.id !== deleteTarget.category.id)
          .map((c) => ({ id: c.id, name: c.name }));
        await updateAdminLicenseType(deleteTarget.typeItem.id, {
          categories: nextCategories,
        });
        toast.success("Category deleted successfully");
      }
      setDeleteTarget(null);
      await fetchLicenseTypes();
    } catch (err: any) {
      console.error("Delete error:", err);
      toast.error(
        err?.message ||
          `Failed to delete ${deleteTarget.kind === "type" ? "license type" : "category"}`,
      );
    } finally {
      setDeleting(false);
    }
  };

  const formatDate = (iso?: string) => {
    if (!iso) return "—";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "—";
    return d.toLocaleDateString("en-US", {
      month: "2-digit",
      day: "2-digit",
      year: "numeric",
    });
  };

  return (
    <div className="space-y-6">
      {/* ===================== SUMMARY STATS ===================== */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-[14px] p-[18px_20px] shadow-[0_6px_20px_rgba(60,60,60,0.08),0_2px_6px_rgba(60,60,60,0.04)] border border-[#ececec] flex items-center justify-between">
          <div>
            <span className="text-[#7D848D] text-[12.5px] font-medium block mb-1">
              Total License Types
            </span>
            <span className="text-[24px] font-bold text-[#1f1f1f]">
              {loading ? "—" : licenseTypes.length}
            </span>
          </div>
          <div className="w-10 h-10 rounded-xl bg-[#f5efdc] text-[#2d4a23] flex items-center justify-center shrink-0">
            <Tag className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white rounded-[14px] p-[18px_20px] shadow-[0_6px_20px_rgba(60,60,60,0.08),0_2px_6px_rgba(60,60,60,0.04)] border border-[#ececec] flex items-center justify-between">
          <div>
            <span className="text-[#7D848D] text-[12.5px] font-medium block mb-1">
              Total Categories
            </span>
            <span className="text-[24px] font-bold text-[#1f1f1f]">
              {loading ? "—" : totalCategories}
            </span>
          </div>
          <div className="w-10 h-10 rounded-xl bg-[#eef1ea] text-[#2d4a23] flex items-center justify-center shrink-0">
            <Layers className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white rounded-[14px] p-[18px_20px] shadow-[0_6px_20px_rgba(60,60,60,0.08),0_2px_6px_rgba(60,60,60,0.04)] border border-[#ececec] flex items-center justify-between">
          <div>
            <span className="text-[#7D848D] text-[12.5px] font-medium block mb-1">
              Types With Categories
            </span>
            <span className="text-[24px] font-bold text-[#1f1f1f]">
              {loading ? "—" : typesWithCategoriesCount}
            </span>
          </div>
          <div className="w-10 h-10 rounded-xl bg-[#eef1ea] text-[#2d4a23] flex items-center justify-center shrink-0">
            <FolderTree className="w-5 h-5" />
          </div>
        </div>
      </section>

      {/* ===================== FILTER & ACTION BAR ===================== */}
      <section className="bg-white rounded-[14px] p-4 sm:p-5 border border-[#ececec] shadow-[0_6px_20px_rgba(60,60,60,0.10),0_2px_6px_rgba(60,60,60,0.06)] flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 flex-1 min-w-0">
          <div className="relative w-full sm:max-w-xs">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search license types or categories..."
              className="w-full h-[38px] pl-3.5 pr-9 border border-[#e4e4df] bg-white rounded-[6px] text-[#444] text-[13px] placeholder-gray-400 focus:outline-none focus:border-[#2d4a23]"
            />
            {searchQuery ? (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            ) : (
              <Search className="w-4 h-4 text-gray-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            )}
          </div>

          {filteredTypes.length > 0 && (
            <button
              type="button"
              onClick={handleToggleExpandAll}
              className="h-[38px] px-3.5 rounded-[6px] border border-[#e4e4df] bg-white hover:bg-[#f7f7f2] text-[12.5px] font-medium text-[#4a4a4a] transition-colors cursor-pointer whitespace-nowrap"
            >
              {allExpanded ? "Collapse All" : "Expand All Categories"}
            </button>
          )}
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => fetchLicenseTypes(true)}
            disabled={loading || refreshing}
            className="h-[38px] px-3.5 rounded-[6px] border border-[#e4e4df] bg-white hover:bg-[#f7f7f2] text-[#4a4a4a] text-[13px] font-medium transition-colors inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            title="Refresh list"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`}
            />
            <span className="hidden sm:inline">Refresh</span>
          </button>

          <button
            type="button"
            onClick={handleOpenCreateType}
            className="h-[38px] px-4 rounded-[6px] bg-[#0E3E27] hover:bg-[#092c1b] text-white text-[13px] font-medium transition-colors flex items-center gap-2 cursor-pointer shadow-xs whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Add License Type</span>
          </button>
        </div>
      </section>

      {/* ===================== LICENSE TYPES TABLE ===================== */}
      <section className="bg-white rounded-[14px] p-5 pb-4 border border-[#ececec] shadow-[0_6px_20px_rgba(60,60,60,0.10),0_2px_6px_rgba(60,60,60,0.06)]">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-[17px] font-bold text-[#1f1f1f]">
            License Types &amp; Categories
          </h3>
          <span className="text-xs text-[#7D848D]">
            {filteredTypes.length}{" "}
            {filteredTypes.length === 1 ? "type" : "types"}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[700px] text-left border-collapse text-[13px]">
            <thead>
              <tr className="border-b border-[#ececec]">
                <th className="py-3.5 px-3 font-semibold text-[#111111] text-[13px] w-12">
                  #
                </th>
                <th className="py-3.5 px-3 font-semibold text-[#111111] text-[13px]">
                  License Type
                </th>
                <th className="py-3.5 px-3 font-semibold text-[#111111] text-[13px]">
                  Categories
                </th>
                <th className="py-3.5 px-3 font-semibold text-[#111111] text-[13px]">
                  Created
                </th>
                <th className="py-3.5 px-3 font-semibold text-[#111111] text-[13px]">
                  Updated
                </th>
                <th className="py-3.5 px-3 text-right font-semibold text-[#111111] text-[13px]">
                  Actions
                </th>
              </tr>
            </thead>

            <tbody className="divide-y divide-[#f1f1ed] text-[13px]">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-16 text-center text-[#7D848D]">
                    <div className="flex flex-col items-center justify-center gap-2">
                      <Loader2 className="w-6 h-6 animate-spin text-[#2d4a23]" />
                      <span className="text-[13px] font-medium text-[#7D848D]">
                        Loading license types...
                      </span>
                    </div>
                  </td>
                </tr>
              ) : filteredTypes.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-16 text-center text-[#7D848D]">
                    <div className="flex flex-col items-center justify-center gap-1.5">
                      <AlertCircle className="w-8 h-8 text-gray-300" />
                      <p className="text-[13px] font-semibold text-gray-700">
                        {searchQuery
                          ? "No license types match your search."
                          : "No license types found."}
                      </p>
                      <p className="text-xs text-gray-400">
                        {searchQuery
                          ? "Try a different search keyword."
                          : 'Click "Add License Type" to create one.'}
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                filteredTypes.map((lt, idx) => {
                  const categories = lt.categories || [];
                  const isExpanded = Boolean(expandedIds[lt.id]);

                  return (
                    <React.Fragment key={lt.id}>
                      <tr className="hover:bg-[#fbfbf8] transition-colors">
                        {/* Index */}
                        <td className="py-3.5 px-3 text-[#7D848D] align-middle font-mono text-xs">
                          {idx + 1}
                        </td>

                        {/* Name + Expand Toggle */}
                        <td className="py-3.5 px-3 align-middle">
                          <div className="flex items-center gap-2.5">
                            <button
                              type="button"
                              onClick={() => toggleExpand(lt.id)}
                              aria-label={
                                isExpanded
                                  ? `Collapse ${lt.name} categories`
                                  : `Expand ${lt.name} categories`
                              }
                              className="w-6 h-6 rounded-md border border-[#e4e4df] bg-white hover:bg-[#f5efdc]/60 text-[#4a4a4a] inline-flex items-center justify-center transition-colors cursor-pointer shrink-0"
                            >
                              {isExpanded ? (
                                <ChevronDown className="w-3.5 h-3.5" />
                              ) : (
                                <ChevronRight className="w-3.5 h-3.5" />
                              )}
                            </button>
                            <div className="w-[30px] h-[30px] rounded-[7px] bg-[#f5efdc] text-[#2d4a23] flex items-center justify-center shrink-0">
                              <Tag className="w-4 h-4" />
                            </div>
                            <span className="font-semibold text-[#1f1f1f] text-[13.5px] capitalize">
                              {lt.name}
                            </span>
                          </div>
                        </td>

                        {/* Categories Summary Pills */}
                        <td className="py-3.5 px-3 align-middle">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => toggleExpand(lt.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11.5px] font-semibold bg-[#eef1ea] text-[#2d4a23] border border-[#dce4d5] hover:bg-[#e3eadc] transition-colors cursor-pointer"
                            >
                              <Layers className="w-3 h-3" />
                              <span>
                                {categories.length}{" "}
                                {categories.length === 1
                                  ? "category"
                                  : "categories"}
                              </span>
                            </button>

                            {categories.slice(0, 3).map((cat) => (
                              <span
                                key={cat.id}
                                className="inline-flex items-center px-2 py-0.5 rounded-[6px] text-[11.5px] font-medium bg-[#f7f7f2] text-[#4a4a4a] border border-[#e4e4df]"
                              >
                                {cat.name}
                              </span>
                            ))}
                            {categories.length > 3 && (
                              <button
                                type="button"
                                onClick={() => toggleExpand(lt.id)}
                                className="text-[11px] font-medium text-[#2d4a23] hover:underline cursor-pointer"
                              >
                                +{categories.length - 3} more
                              </button>
                            )}
                          </div>
                        </td>

                        {/* Created */}
                        <td className="py-3.5 px-3 align-middle text-[#7D848D] whitespace-nowrap">
                          {formatDate(lt.created_at)}
                        </td>

                        {/* Updated */}
                        <td className="py-3.5 px-3 align-middle text-[#7D848D] whitespace-nowrap">
                          {formatDate(lt.updated_at)}
                        </td>

                        {/* Actions */}
                        <td className="py-3.5 px-3 text-right align-middle whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5 justify-end">
                            <button
                              type="button"
                              onClick={() => handleOpenCreateCategory(lt)}
                              title="Add Category"
                              className="h-[30px] px-2.5 border border-[#e2e2dc] rounded-[7px] bg-white text-[#2d4a23] hover:bg-[#f5efdc]/60 hover:border-[#cfd8c6] inline-flex items-center gap-1 text-[11.5px] font-semibold transition-colors cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span className="hidden sm:inline">
                                Add Category
                              </span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleOpenEditType(lt)}
                              title="Edit License Type"
                              aria-label={`Edit ${lt.name}`}
                              className="w-[30px] h-[30px] border border-[#e2e2dc] rounded-[7px] bg-white text-[#7D848D] hover:bg-[#f7f7f2] hover:text-[#1f1f1f] hover:border-[#d4d4cd] inline-flex items-center justify-center transition-colors cursor-pointer"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                setDeleteTarget({ kind: "type", item: lt })
                              }
                              title="Delete License Type"
                              aria-label={`Delete ${lt.name}`}
                              className="w-[30px] h-[30px] border border-[#e2e2dc] rounded-[7px] bg-white text-red-500 hover:bg-red-50 hover:border-red-200 inline-flex items-center justify-center transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>

                      {/* Expanded Categories Panel */}
                      {isExpanded && (
                        <tr className="bg-[#fafaf7]">
                          <td colSpan={6} className="px-4 sm:px-10 py-4">
                            <div className="bg-white rounded-[10px] border border-[#e8e8e2] p-4 space-y-3">
                              <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#f0f0ea]">
                                <div className="flex items-center gap-2">
                                  <FolderTree className="w-4 h-4 text-[#2d4a23]" />
                                  <h4 className="text-[13px] font-semibold text-[#1f1f1f]">
                                    Categories for{" "}
                                    <span className="capitalize">
                                      {lt.name}
                                    </span>
                                  </h4>
                                  <span className="text-[11px] font-medium text-[#7D848D] bg-[#f4f4ee] px-2 py-0.5 rounded-full">
                                    {categories.length}
                                  </span>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => handleOpenCreateCategory(lt)}
                                  className="h-[30px] px-3 rounded-[6px] bg-[#0E3E27] hover:bg-[#092c1b] text-white text-[12px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                  <span>Add Category</span>
                                </button>
                              </div>

                              {categories.length === 0 ? (
                                <div className="py-5 text-center text-xs text-[#7D848D]">
                                  No categories added to{" "}
                                  <span className="font-medium text-[#1f1f1f] capitalize">
                                    {lt.name}
                                  </span>{" "}
                                  yet.
                                </div>
                              ) : (
                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                                  {categories.map((cat) => (
                                    <div
                                      key={cat.id}
                                      className="flex items-center justify-between gap-2 px-3 py-2 rounded-[8px] border border-[#ecece6] bg-[#fcfcfa] hover:border-[#d5d8ce] transition-colors"
                                    >
                                      <div className="min-w-0">
                                        <div className="text-[13px] font-semibold text-[#1f1f1f] truncate">
                                          {cat.name}
                                        </div>
                                        {cat.updated_at && (
                                          <div className="text-[11px] text-[#8a8f98]">
                                            Updated {formatDate(cat.updated_at)}
                                          </div>
                                        )}
                                      </div>

                                      <div className="flex items-center gap-1 shrink-0">
                                        <button
                                          type="button"
                                          onClick={() =>
                                            handleOpenEditCategory(lt, cat)
                                          }
                                          title="Edit Category"
                                          aria-label={`Edit category ${cat.name}`}
                                          className="w-7 h-7 rounded-[6px] border border-[#e2e2dc] bg-white text-[#7D848D] hover:bg-[#f7f7f2] hover:text-[#1f1f1f] inline-flex items-center justify-center transition-colors cursor-pointer"
                                        >
                                          <Edit2 className="w-3 h-3" />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setDeleteTarget({
                                              kind: "category",
                                              typeItem: lt,
                                              category: cat,
                                            })
                                          }
                                          title="Delete Category"
                                          aria-label={`Delete category ${cat.name}`}
                                          className="w-7 h-7 rounded-[6px] border border-[#e2e2dc] bg-white text-red-500 hover:bg-red-50 hover:border-red-200 inline-flex items-center justify-center transition-colors cursor-pointer"
                                        >
                                          <Trash2 className="w-3 h-3" />
                                        </button>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* ===================== UNIFIED LICENSE TYPE & CATEGORIES DIALOG ===================== */}
      <LicenseTypeFormDialog
        isOpen={formDialogOpen}
        onClose={() => {
          setFormDialogOpen(false);
          setEditingType(null);
          setStartWithNewCategory(false);
          setFocusCategoryId(null);
        }}
        licenseType={editingType}
        startWithNewCategory={startWithNewCategory}
        focusCategoryId={focusCategoryId}
        onSuccess={() => fetchLicenseTypes()}
      />

      {/* ===================== DELETE CONFIRMATION MODAL ===================== */}
      {deleteTarget && (
        <div
          onClick={() => {
            if (!deleting) setDeleteTarget(null);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in duration-200"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl w-full max-w-sm shadow-2xl border border-gray-100 p-6 text-center"
          >
            <div className="w-12 h-12 rounded-full bg-red-50 text-red-600 flex items-center justify-center mx-auto mb-3">
              <Trash2 className="w-6 h-6" />
            </div>
            <h3 className="text-base font-bold text-gray-900 mb-1">
              {deleteTarget.kind === "type"
                ? "Delete License Type"
                : "Delete Category"}
            </h3>
            <p className="text-xs text-gray-500 mb-5">
              {deleteTarget.kind === "type" ? (
                <>
                  Are you sure you want to delete{" "}
                  <span className="font-semibold text-gray-800 capitalize">
                    {deleteTarget.item.name}
                  </span>
                  ?{" "}
                  {(deleteTarget.item.categories || []).length > 0 &&
                    `Its ${(deleteTarget.item.categories || []).length} nested categories will also be affected. `}
                  This action cannot be undone.
                </>
              ) : (
                <>
                  Are you sure you want to delete category{" "}
                  <span className="font-semibold text-gray-800">
                    {deleteTarget.category.name}
                  </span>{" "}
                  from{" "}
                  <span className="font-semibold text-gray-800 capitalize">
                    {deleteTarget.typeItem.name}
                  </span>
                  ? This action cannot be undone.
                </>
              )}
            </p>
            <div className="flex items-center justify-center gap-2.5">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-lg border border-gray-200 text-xs font-semibold text-gray-600 hover:bg-gray-50 transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                className="px-5 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50 transition-colors cursor-pointer"
              >
                {deleting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Delete</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
