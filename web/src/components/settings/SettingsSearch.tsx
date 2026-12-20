import type { RefObject } from 'react';
import RiCloseLine from 'open-design-ui/icons/close-line';
import RiSearchLine from 'open-design-ui/icons/search-line';
import { Button } from 'open-design-ui/button';
import { settingsNav } from '../../i18n/settings-nav';
import { useAppStore } from '../../store/useAppStore';

interface SettingsSearchProps {
  inputRef: RefObject<HTMLInputElement | null>;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
  testId: string;
  disabled?: boolean;
}

export function SettingsSearch({ inputRef, placeholder, value, onChange, testId, disabled }: SettingsSearchProps) {
  const clearLabel = useAppStore((s) => settingsNav[s.locale === 'zh-CN' ? 'zh-CN' : 'en-US'].clearSearch);
  return (
    <div className={`otv-sc-search-wrap${value ? ' otv-sc-search-wrap--has-value' : ''}`}>
      <RiSearchLine size={13} className="otv-sc-search-icon" aria-hidden="true" />
      <input
        ref={inputRef}
        type="search"
        name={`${testId}-input`}
        className="otv-sc-search-input"
        data-testid={`${testId}-input`}
        aria-label={placeholder}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="none"
        spellCheck={false}
        inputMode="search"
        enterKeyHint="search"
        data-lpignore="true"
        data-1p-ignore="true"
        data-bwignore="true"
        value={value}
        disabled={disabled}
        onChange={(e) => {
          const native = e.nativeEvent as InputEvent;
          // Chrome can autofill a saved URL/username into an unfocused text input when
          // another provider's password fields appear. That event has no inputType.
          // Ignore it so browser autofill can never turn into a settings search query.
          if (!native.inputType) {
            e.currentTarget.value = value;
            return;
          }
          onChange(e.target.value);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && !e.nativeEvent.isComposing && value) {
            e.preventDefault();
            e.stopPropagation();
            onChange('');
          }
        }}
        placeholder={placeholder}
      />
      {value && (
        <Button
          type="button"
          variant="ghost"
          size="xs"
          className="otv-sc-search-clear"
          data-testid={`${testId}-clear`}
          disabled={disabled}
          aria-label={clearLabel}
          title={clearLabel}
          icon={<RiCloseLine size={13} aria-hidden="true" />}
          onClick={() => {
            onChange('');
            inputRef.current?.focus();
          }}
        />
      )}
    </div>
  );
}
