"use client";

import React, { useState, useEffect, useRef } from "react";
import { Calendar, X } from "lucide-react";

export interface DateRangePickerProps {
  startDate: string;
  endDate: string;
  onChange: (startDate: string, endDate: string) => void;
  placeholder?: string;
  title?: string;
  disabled?: boolean;
  align?: "left" | "right";
  className?: string;
  triggerClassName?: string;
  id?: string;
}

/**
 * Reusable start_date / end_date range picker popover matching admin filter controls.
 */
export default function DateRangePicker({
  startDate,
  endDate,
  onChange,
  placeholder = "Select Date Range",
  title = "Filter by date range",
  disabled = false,
  align = "left",
  className = "",
  triggerClassName = "",
  id,
}: DateRangePickerProps) {
  const [open, setOpen] = useState(false);
  const [draftStart, setDraftStart] = useState(startDate);
  const [draftEnd, setDraftEnd] = useState(endDate);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setDraftStart(startDate);
    setDraftEnd(endDate);
  }, [startDate, endDate]);

  useEffect(() => {
    if (!open) return;

    const handleOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
      }
    };

    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const hasValue = Boolean(startDate || endDate);

  const displayLabel =
    startDate && endDate
      ? `${startDate} to ${endDate}`
      : startDate
        ? `From ${startDate}`
        : endDate
          ? `Until ${endDate}`
          : placeholder;

  const handleToggle = () => {
    if (disabled) return;
    setDraftStart(startDate);
    setDraftEnd(endDate);
    setOpen((prev) => !prev);
  };

  const handleApply = () => {
    let nextStart = draftStart;
    let nextEnd = draftEnd;
    if (nextStart && nextEnd && nextStart > nextEnd) {
      nextStart = draftEnd;
      nextEnd = draftStart;
    }
    onChange(nextStart, nextEnd);
    setOpen(false);
  };

  const handleClear = (e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setDraftStart("");
    setDraftEnd("");
    onChange("", "");
    setOpen(false);
  };

  return (
    <div
      ref={containerRef}
      className={`relative ${className || "w-full sm:w-auto min-w-[225px]"}`}
    >
      <div
        role="button"
        tabIndex={disabled ? -1 : 0}
        id={id}
        title={title}
        aria-expanded={open}
        aria-disabled={disabled}
        onClick={handleToggle}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            handleToggle();
          }
        }}
        className={`w-full h-[38px] pl-3.5 pr-8 border border-[#e4e4df] rounded-[8px] bg-white text-[13px] flex items-center justify-between gap-2 transition-colors select-none shadow-[0_1px_2px_rgba(0,0,0,0.03)] ${
          disabled
            ? "opacity-60 cursor-not-allowed"
            : "hover:border-[#cfcfca] focus:border-[#2D4A23] cursor-pointer"
        } ${hasValue ? "text-[#1f1f1f] font-medium" : "text-[#4a4a4a]"} ${triggerClassName}`}
      >
        <span className="truncate">{displayLabel}</span>
      </div>

      {hasValue && !disabled ? (
        <button
          type="button"
          onClick={handleClear}
          title="Clear date range"
          aria-label="Clear date range"
          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-700 p-0.5 rounded cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      ) : (
        <Calendar className="w-3.5 h-3.5 text-[#888] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
      )}

      {open && (
        <div
          className={`absolute top-[42px] z-30 bg-white border border-[#ececec] rounded-[10px] p-3.5 shadow-xl w-64 space-y-2.5 text-xs animate-in fade-in duration-150 ${
            align === "right" ? "right-0" : "left-0"
          }`}
        >
          <div className="font-semibold text-gray-700 pb-1.5 border-b border-gray-100 flex items-center justify-between">
            <span>Filter Date Range</span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="text-gray-400 hover:text-gray-600 cursor-pointer"
              aria-label="Close date picker"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-1">
            <label className="text-gray-500 block text-[11px] font-medium">
              Start Date
            </label>
            <input
              type="date"
              value={draftStart}
              max={draftEnd || undefined}
              onChange={(e) => setDraftStart(e.target.value)}
              className="w-full h-8 px-2 border border-gray-200 rounded-[6px] text-xs text-gray-800 focus:outline-none focus:border-[#1f3d2a]"
            />
          </div>

          <div className="space-y-1">
            <label className="text-gray-500 block text-[11px] font-medium">
              End Date
            </label>
            <input
              type="date"
              value={draftEnd}
              min={draftStart || undefined}
              onChange={(e) => setDraftEnd(e.target.value)}
              className="w-full h-8 px-2 border border-gray-200 rounded-[6px] text-xs text-gray-800 focus:outline-none focus:border-[#1f3d2a]"
            />
          </div>

          <div className="flex items-center justify-between pt-1.5 border-t border-gray-100">
            <button
              type="button"
              onClick={() => handleClear()}
              className="text-gray-500 hover:text-gray-800 text-[11.5px] font-medium cursor-pointer"
            >
              Clear
            </button>
            <button
              type="button"
              onClick={handleApply}
              className="px-3 py-1.5 bg-[#1f3d2a] hover:bg-[#295034] text-white rounded-[6px] text-[11.5px] font-semibold cursor-pointer transition-colors"
            >
              Apply
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
