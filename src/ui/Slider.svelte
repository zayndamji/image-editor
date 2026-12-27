<script lang="ts">
  interface Props { label: string; value: number; min: number; max: number; step?: number; unit?: string; onchange: (v: number) => void; ondone?: () => void }
  let { label, value, min, max, step = 1, unit = '', onchange, ondone }: Props = $props();
  const id = $props.id();
  const put = (v: number) => { if (Number.isFinite(v)) onchange(Math.min(max, Math.max(min, v))); };
</script>

<div class="slider">
  <label for={id}>{label}</label>
  <span><input type="number" aria-label="{label} value" {min} {max} {step} {value} onchange={(e) => { put(e.currentTarget.valueAsNumber); e.currentTarget.value = String(value); ondone?.(); }}>{unit ? (unit === '°' || unit === '%' ? unit : ` ${unit}`) : ''}</span>
  <input {id} type="range" {min} {max} {step} {value} oninput={(e) => put(e.currentTarget.valueAsNumber)} onchange={() => ondone?.()}>
</div>

<style>
  .slider { display: grid; grid-template-columns: 1fr auto; align-items: baseline; row-gap: 2px; }
  span { color: var(--soft); white-space: nowrap; }
  /* No arrows, whose empty space would keep the number away from its unit. */
  input[type='number'] { width: 4em; text-align: right; border-color: transparent; background: none; padding: 2px 3px; margin-right: -3px; font-variant-numeric: tabular-nums; appearance: textfield; }
  input[type='number']::-webkit-inner-spin-button, input[type='number']::-webkit-outer-spin-button { appearance: none; margin: 0; }
  input[type='number']:hover, input[type='number']:focus { border-color: var(--line); }
  input[type='range'] { grid-column: 1 / -1; width: 100%; margin: 0; height: 24px; accent-color: var(--accent); }
</style>
