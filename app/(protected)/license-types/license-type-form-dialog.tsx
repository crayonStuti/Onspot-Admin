"use client";

import React, { useEffect, useRef, useState } from "react";
import { Loader2, Minus, Plus, Tag, X } from "lucide-react";
import { toast } from "sonner";
import {
  AdminLicenseTypeItem,
  LicenseTypeCategoryInput,
  createAdminLicenseType,
  updateAdminLicenseType,
} from "@/lib/api";

interface CategoryDraft {
  key: string;
  id?: string;
  name: string;
}

interface LicenseTypeFormDialogProps {
  isOpen: boolean;
  onClose: () => void;
  licenseType: AdminLicenseTypeItem | null;
  onSuccess: () => void | Promise<void>;
  /** When true, opens with an additional blank category row ready for input. */
  startWithNewCategory?: boolean;
  /** Optional category ID to focus when opening in edit mode. */
  focusCategoryId?: string | null;
}

let draftCounter = 0;
function nextDraftKey(): string {
  draftCounter += 1;
  return `cat-draft-${draftCounter}`;
}

export function LicenseTypeFormDialog(props: LicenseTypeFormDialogProps) {
  if (!props.isOpen) return null;

  const dialogKey = [
    props.licenseType?.id || "new",
    props.startWithNewCategory ? "add-cat" : "base",
    props.focusCategoryId || "none",
  ].join(":");

  return <LicenseTypeFormDialogContent key={dialogKey} {...props} />;
}

function LicenseTypeFormDialogContent({
  onClose,
  licenseType,
  onSuccess,
  startWithNewCategory = false,
  focusCategoryId = null,
}: LicenseTypeFormDialogProps) {
  const initialFocusKeyRef = useRef<string | null>(null);

  const [name, setName] = useState(() => licenseType?.name || "");
  const [categories, setCategories] = useState<CategoryDraft[]>(() => {
    const initial: CategoryDraft[] = (licenseType?.categories || []).map(
      (cat) => ({
        key: cat.id || nextDraftKey(),
        id: cat.id,
        name: cat.name || "",
      }),
    );

    if (startWithNewCategory) {
      const addedKey = nextDraftKey();
      initial.push({ key: addedKey, name: "" });
      initialFocusKeyRef.current = addedKey;
    } else if (focusCategoryId) {
      initialFocusKeyRef.current = focusCategoryId;
    }

    return initial;
  });
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const categoryInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const pendingFocusKeyRef = useRef<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const targetKey =
        pendingFocusKeyRef.current || initialFocusKeyRef.current;
      if (targetKey && categoryInputRefs.current[targetKey]) {
        categoryInputRefs.current[targetKey]?.focus();
        pendingFocusKeyRef.current = null;
        initialFocusKeyRef.current = null;
      } else if (!licenseType && nameInputRef.current) {
        nameInputRef.current.focus();
      }
    }, 30);

    return () => window.clearTimeout(timer);
  }, [licenseType, categories.length]);

  const handleAddCategoryRow = () => {
    const key = nextDraftKey();
    pendingFocusKeyRef.current = key;
    setCategories((prev) => [...prev, { key, name: "" }]);
    if (error) setError(null);
  };

  const handleCategoryChange = (key: string, value: string) => {
    setCategories((prev) =>
      prev.map((item) => (item.key === key ? { ...item, name: value } : item)),
    );
    if (error) setError(null);
  };

  const handleRemoveCategoryRow = (key: string) => {
    setCategories((prev) => prev.filter((item) => item.key !== key));
    if (error) setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    const trimmedName = name.trim();
    if (!trimmedName) {
      setError("License type name is required.");
      nameInputRef.current?.focus();
      return;
    }

    const hasBlankCategory = categories.some((cat) => !cat.name.trim());
    if (hasBlankCategory) {
      setError(
        "Please fill in all category names or remove empty category rows.",
      );
      return;
    }

    const cleanedCategories: LicenseTypeCategoryInput[] = categories.map(
      (cat) => ({
        ...(cat.id ? { id: cat.id } : {}),
        name: cat.name.trim(),
      }),
    );

    setIsLoading(true);
    setError(null);

    try {
      if (licenseType) {
        await updateAdminLicenseType(licenseType.id, {
          name: trimmedName,
          categories: cleanedCategories,
        });
        toast.success("License type updated successfully");
      } else {
        await createAdminLicenseType({
          name: trimmedName,
          categories: cleanedCategories,
        });
        toast.success("License type created successfully");
      }

      await onSuccess();
      onClose();
    } catch (err: unknown) {
      console.error("Save license type error:", err);
      const message =
        err instanceof Error ? err.message : "Failed to save license type";
      toast.error(message);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div
      onClick={() => {
        if (!isLoading) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in duration-200"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl w-full max-w-[500px] shadow-2xl border border-gray-100 p-6"
      >
        {/* Header */}
        <div className="flex items-start justify-between pb-4 border-b border-gray-100">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#f5efdc] text-[#2d4a23] flex items-center justify-center shrink-0">
              <Tag className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-gray-900">
                {licenseType ? "Edit License Type" : "Create License Type"}
              </h3>
              <p className="text-xs text-gray-500 mt-0.5">
                {licenseType
                  ? "Update license type details and manage its categories."
                  : "Add a new license type and optional categories."}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isLoading}
            aria-label="Close modal"
            className="p-1.5 text-gray-400 hover:text-gray-700 rounded-lg hover:bg-gray-100 transition-colors cursor-pointer disabled:opacity-50"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="pt-5 space-y-4">
          {/* License Type Name */}
          <div>
            <label
              htmlFor="license-type-name-input"
              className="block text-xs font-semibold text-gray-700 mb-1.5"
            >
              License Type Name <span className="text-red-500">*</span>
            </label>
            <input
              id="license-type-name-input"
              ref={nameInputRef}
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (error) setError(null);
              }}
              placeholder="e.g. Boating, Hunting, Fishing"
              disabled={isLoading}
              className="w-full h-10 px-3.5 border border-[#e4e4df] bg-white rounded-lg text-sm text-[#333] placeholder:text-gray-400 focus:outline-none focus:border-[#2d4a23] disabled:opacity-60"
            />
          </div>

          {/* Categories Section (brand-form-dialog style) */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-semibold text-gray-700">
                Categories
                {categories.length > 0 && (
                  <span className="ml-1.5 text-[11px] font-medium text-gray-400">
                    ({categories.length})
                  </span>
                )}
              </label>

              <button
                type="button"
                onClick={handleAddCategoryRow}
                disabled={isLoading}
                className="h-7 px-2.5 rounded-md border border-[#e4e4df] bg-white hover:bg-[#f7f7f2] text-[#2d4a23] text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Category</span>
              </button>
            </div>

            {categories.length === 0 ? (
              <div className="rounded-lg border border-dashed border-[#dcdcd5] bg-[#fafaf7] p-4 text-center text-xs text-gray-500">
                No categories added. Click &quot;+ Add Category&quot; to add
                categories.
              </div>
            ) : (
              <div className="space-y-2 max-h-[190px] overflow-y-auto pr-1">
                {categories.map((cat, index) => (
                  <div key={cat.key} className="flex items-center gap-2">
                    <input
                      ref={(el) => {
                        categoryInputRefs.current[cat.key] = el;
                      }}
                      type="text"
                      value={cat.name}
                      onChange={(e) =>
                        handleCategoryChange(cat.key, e.target.value)
                      }
                      placeholder={`Category ${index + 1} name`}
                      disabled={isLoading}
                      className="flex-1 h-9 px-3 border border-[#e4e4df] bg-white rounded-lg text-sm text-[#333] placeholder:text-gray-400 focus:outline-none focus:border-[#2d4a23] disabled:opacity-60"
                    />
                    <button
                      type="button"
                      onClick={() => handleRemoveCategoryRow(cat.key)}
                      disabled={isLoading}
                      title="Remove category"
                      aria-label={`Remove category ${cat.name || index + 1}`}
                      className="h-9 w-9 shrink-0 rounded-lg text-red-500 hover:text-red-700 hover:bg-red-50 inline-flex items-center justify-center transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {error && (
            <p className="text-xs font-medium text-red-600">{error}</p>
          )}

          {/* Footer */}
          <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-gray-100">
            <button
              type="button"
              onClick={onClose}
              disabled={isLoading}
              className="px-4 py-2 rounded-lg border border-gray-200 text-xs font-semibold text-gray-600 hover:bg-gray-50 transition-colors cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isLoading}
              className="px-5 py-2 rounded-lg bg-[#0E3E27] hover:bg-[#092c1b] text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 transition-colors cursor-pointer"
            >
              {isLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>
                {licenseType ? "Update License Type" : "Create License Type"}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
