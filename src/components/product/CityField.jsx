import { useId, useState } from 'react';
import { MapPin } from 'lucide-react';
import { suggestMoroccanCities } from '../../data/moroccanCities';

export default function CityField({ value, onChange, error }) {
  const id = useId();
  const [focused, setFocused] = useState(false);
  const [active, setActive] = useState(-1);
  const suggestions = suggestMoroccanCities(value);
  const open = focused && suggestions.length > 0;

  function select(city) {
    onChange(city.ar);
    setFocused(false);
    setActive(-1);
  }

  function keyDown(event) {
    if (event.key === 'Escape') { setFocused(false); setActive(-1); return; }
    if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && suggestions.length) {
      event.preventDefault();
      setFocused(true);
      setActive(current => current < 0
        ? (event.key === 'ArrowDown' ? 0 : suggestions.length - 1)
        : (current + (event.key === 'ArrowDown' ? 1 : -1) + suggestions.length) % suggestions.length);
    }
    if (event.key === 'Enter' && open && active >= 0 && suggestions[active]) {
      event.preventDefault();
      select(suggestions[active]);
    }
  }

  return <div className="relative">
    <label className="relative block" htmlFor={id}>
      <span className="sr-only">المدينة</span>
      <MapPin aria-hidden="true" size={16} className="pointer-events-none absolute top-3 right-3 text-brand"/>
      <input id={id} name="city" type="text" required maxLength={100} autoComplete="off"
        role="combobox" aria-autocomplete="list" aria-expanded={open} aria-controls={`${id}-list`}
        aria-activedescendant={open && active >= 0 && suggestions[active] ? `${id}-option-${active}` : undefined}
        aria-invalid={Boolean(error)} aria-describedby={error ? 'error-city' : undefined}
        value={value} placeholder="المدينة" onFocus={() => setFocused(true)} onBlur={() => { setFocused(false); setActive(-1); }}
        onChange={event => { onChange(event.target.value); setFocused(true); setActive(-1); }} onKeyDown={keyDown}
        className="h-11 w-full min-w-0 rounded border border-[#e0e7ef] bg-white pr-9 pl-3 text-right text-sm text-brand placeholder:text-gray-500"/>
    </label>
    {open && <ul id={`${id}-list`} role="listbox" aria-label="اقتراحات المدن المغربية" className="absolute z-20 mt-1 max-h-56 w-full overflow-auto rounded border border-blue-100 bg-white py-1 shadow-lg">
      {suggestions.map((city, index) => <li key={city.ar} id={`${id}-option-${index}`} role="option" aria-selected={active === index}
        onMouseDown={event => event.preventDefault()} onClick={() => select(city)}
        className={`cursor-pointer px-3 py-2 text-sm text-brand hover:bg-blue-50 ${active === index ? 'bg-blue-50' : ''}`}>
        <span>{city.ar}</span><bdi className="mr-2 text-xs text-slate-500">{city.fr}</bdi>
      </li>)}
    </ul>}
    {error && <p id="error-city" className="mt-1 text-xs text-red-700">{error}</p>}
  </div>;
}
