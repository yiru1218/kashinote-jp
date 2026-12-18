//* =========================================================================
//* 🎯 Component: CustomSelect
//* 📄 Description: 自訂樣式下拉選單（支援淺色／深色模式一致外觀與鍵盤操作）
//* =========================================================================

// #region ⚛️ React Core
import { useEffect, useRef, useState } from "react";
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
  // #endregion

  // #region 🎣 Hooks
  const wrapperRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDownOutside = (event: PointerEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsOpen(false);
      }
    };

    document.addEventListener("pointerdown", handlePointerDownOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDownOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);
  // #endregion

  // #region 🌐 API Services
  // #endregion

  // #region ⚙️ Logic / Handlers
  const selectedOption = options.find((opt) => opt.value === value);

  const handleToggleOpen = () => {
    setIsOpen((prev) => {
      const next = !prev;
      if (next && wrapperRef.current) {
        const rect = wrapperRef.current.getBoundingClientRect();
        const spaceBelow = window.innerHeight - rect.bottom;
        const spaceAbove = rect.top;
        setOpenUpward(spaceBelow < 260 && spaceAbove > spaceBelow);
      }
      return next;
    });
  };

  const handleSelect = (nextValue: string) => {
    onChange(nextValue);
    setIsOpen(false);
  };
  // #endregion

  // #region 🎨 Render UI
  return (
    <div ref={wrapperRef} className="custom-select">
      <button
        id={id}
        type="button"
        className={isOpen ? "custom-select__trigger custom-select__trigger--open" : "custom-select__trigger"}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-label={ariaLabel}
        onClick={handleToggleOpen}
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
          {options.map((option) => {
            const isSelected = option.value === value;
            return (
              <li key={option.value} role="option" aria-selected={isSelected}>
                <button
                  type="button"
                  className={isSelected ? "custom-select__option custom-select__option--selected" : "custom-select__option"}
                  onClick={() => handleSelect(option.value)}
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
