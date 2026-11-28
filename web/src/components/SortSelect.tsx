type Sort = 'newest' | 'name' | undefined

const OPTIONS: { value: string; label: string }[] = [
  { value: 'oldest', label: 'Longest serving' },
  { value: 'newest', label: 'Joined most recently' },
  { value: 'name', label: 'Name A to Z' },
]

export function SortSelect({ value, onChange }: { value: Sort; onChange: (sort: Sort) => void }) {
  return (
    <div className="flex items-center gap-2">
      <label htmlFor="sort" className="text-sm text-muted-foreground">
        Sort by
      </label>
      <select
        id="sort"
        value={value ?? 'oldest'}
        onChange={(event) => onChange(event.target.value === 'oldest' ? undefined : (event.target.value as Sort))}
        className="h-9 cursor-pointer rounded-md border border-input px-2 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        {OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  )
}
