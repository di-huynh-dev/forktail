import { useCallback, useRef, useState } from "react";
import { Icon } from "@/core/components/icon/WorkspaceControls";
import { useI18n } from "@/core/i18n/i18n";
import { CommitMenu } from "./CommitMenu";

export type CommitOption = {
  id: string;
  label: string;
  short?: string;
  hint: string;
  checked: boolean;
  disabled?: boolean;
  onChange?: (checked: boolean) => void;
};

export function CommitOptionItems({
  options,
  onToggle,
}: {
  options: CommitOption[];
  onToggle: (option: CommitOption) => void;
}) {
  return options.map((option) => (
    <button
      key={option.id}
      type="button"
      role="menuitemcheckbox"
      aria-checked={option.checked}
      disabled={option.disabled}
      onClick={() => onToggle(option)}
    >
      <span className="commit-menu-check">{option.checked && <Icon name="check" size={13} />}</span>
      <span>
        <strong>{option.label}</strong>
        <small>{option.hint}</small>
      </span>
    </button>
  ));
}

export function CommitOptions({ options }: { options: CommitOption[] }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLSpanElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => setOpen(false), []);
  return (
    <span className="commit-option-row">
      <span ref={anchor}>
        <button
          ref={trigger}
          type="button"
          className="commit-options-button"
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          onKeyDown={(event) => {
            if (event.key !== "ArrowDown") return;
            event.preventDefault();
            setOpen(true);
          }}
        >
          <Icon name="settings-2" size={13} />
          <span>{t("commitForm.options")}</span>
        </button>
      </span>
      {options
        .filter(({ checked }) => checked)
        .map(({ id, label, short, disabled, onChange }) => (
          <button
            key={id}
            type="button"
            className="commit-option-chip"
            aria-label={t("commitForm.optionOff", { name: label })}
            title={t("commitForm.optionOff", { name: label })}
            disabled={disabled}
            onClick={() => {
              onChange?.(false);
              trigger.current?.focus();
            }}
          >
            {short ?? label}
            <Icon name="x" size={11} />
          </button>
        ))}
      {open && (
        <CommitMenu anchor={anchor} trigger={trigger} label={t("commitForm.options")} onClose={close}>
          <CommitOptionItems
            options={options}
            onToggle={({ checked, onChange }) => {
              close();
              trigger.current?.focus();
              onChange?.(!checked);
            }}
          />
        </CommitMenu>
      )}
    </span>
  );
}
