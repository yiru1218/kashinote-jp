//* =========================================================================
//* 🎯 Component: CustomSelect
//* 📄 Description: 自訂樣式下拉選單（支援淺色／深色模式一致外觀與完整鍵盤操作）
//* =========================================================================

// #region ⚛️ React Core
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
// #endregion

// #region 📦 Third-party
import { Check, ChevronDown } from "lucide-react";
// #endregion

// #region 🏠 Local Assets & Components
// #endregion

export interface SelectOption {
  value: string;
  label: string;
  hint?: string;
}

interface CustomSelectProps {
  id?: string;
  ariaLabel?: string;
  value: string;
  placeholder?: string;
  options: SelectOption[];
  onChange: (value: string) => void;
}

const CustomSelect = ({
  id,
  ariaLabel,
  value,
  placeholder = "請選擇...",
  options,
  onChange,
}: CustomSelectProps) => {
  // #region 💾 Local State
  const [isOpen, setIsOpen] = useState(false);
  const [openUpward, setOpenUpward] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  // #endregion

  // #region 🎣 Hooks
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDownOutside = (event: PointerEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener("pointerdown", handlePointerDownOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDownOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || highlightedIndex < 0) return;
    optionRefs.current[highlightedIndex]?.focus();
  }, [isOpen, highlightedIndex]);
  // #endregion

  // #region 🌐 API Services
  // #endregion

  // #region ⚙️ Logic / Handlers
  const selectedIndex = options.findIndex((opt) => opt.value === value);
  const selectedOption = selectedIndex >= 0 ? options[selectedIndex] : undefined;

  const openMenu = (initialIndex?: number) => {
    if (wrapperRef.current) {
      const rect = wrapperRef.current.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      const spaceAbove = rect.top;
      setOpenUpward(spaceBelow < 260 && spaceAbove > spaceBelow);
    }
    const targetIdx =
      initialIndex !== undefined
        ? initialIndex
        : selectedIndex >= 0
          ? selectedIndex
          : options.length > 0
            ? 0
            : -1;
    setHighlightedIndex(targetIdx);
    setIsOpen(true);
  };

  const handleToggleOpen = () => {
    if (isOpen) {
      setIsOpen(false);
      return;
    }
    openMenu();
  };

  const handleSelect = (nextValue: string) => {
    onChange(nextValue);
    setIsOpen(false);
    triggerRef.current?.focus();
  };

  const handleTriggerKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (options.length === 0) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (!isOpen) {
        openMenu(selectedIndex >= 0 ? selectedIndex : 0);
      } else {
        setHighlightedIndex((prev) => (prev + 1) % options.length);
      }
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      if (!isOpen) {
        openMenu(selectedIndex >= 0 ? selectedIndex : options.length - 1);
      } else {
        setHighlightedIndex((prev) => (prev <= 0 ? options.length - 1 : prev - 1));
      }
    }
  };

  const handleOptionKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (options.length === 0) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setHighlightedIndex((index + 1) % options.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setHighlightedIndex(index <= 0 ? options.length - 1 : index - 1);
    } else if (event.key === "Home") {
      event.preventDefault();
      setHighlightedIndex(0);
    } else if (event.key === "End") {
      event.preventDefault();
      setHighlightedIndex(options.length - 1);
    } else if (event.key === "Tab") {
      setIsOpen(false);
    }
  };
  // #endregion

  // #region 🎨 Render UI
  return (
    <div ref={wrapperRef} className="custom-select">
      <button
        ref={triggerRef}
        id={id}
        type="button"
        className={isOpen ? "custom-select__trigger custom-select__trigger--open" : "custom-select__trigger"}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-label={ariaLabel}
        onClick={handleToggleOpen}
        onKeyDown={handleTriggerKeyDown}
      >
        <span className={selectedOption ? "custom-select__value" : "custom-select__placeholder"}>
          {selectedOption ? selectedOption.label : placeholder}
        </span>
        <ChevronDown
          size={16}
          className={isOpen ? "custom-select__chevron custom-select__chevron--open" : "custom-select__chevron"}
          aria-hidden="true"
        />
      </button>

      {isOpen && (
        <ul
          className={openUpward ? "custom-select__menu custom-select__menu--up" : "custom-select__menu"}
          role="listbox"
          aria-label={ariaLabel}
        >
          {options.map((option, index) => {
            const isSelected = option.value === value;
            return (
              <li key={option.value} role="presentation">
                <button
                  ref={(el) => {
                    optionRefs.current[index] = el;
                  }}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  className={isSelected ? "custom-select__option custom-select__option--selected" : "custom-select__option"}
                  onClick={() => handleSelect(option.value)}
                  onKeyDown={(event) => handleOptionKeyDown(event, index)}
                >
                  <span className="custom-select__option-text">
                    <span className="custom-select__option-label">{option.label}</span>
                    {option.hint && (
                      <span className="custom-select__option-hint">{option.hint}</span>
                    )}
                  </span>
                  {isSelected && <Check size={15} className="custom-select__check" aria-hidden="true" />}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
  // #endregion
};

export default CustomSelect;
