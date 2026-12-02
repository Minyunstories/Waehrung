import { useState } from 'react'
import type { BudgetSnapshot } from '../app/useBudget'
import type { Category, CategoryGroup } from '../model/types'
import { putMany } from '../storage/db'
import { addCategory, addGroup, deleteGroup, moveInList, saveCategory, saveGroup } from '../storage/records'
import { PromptDialog } from '../ui/Dialogs'
import { Icon } from '../ui/Icon'
import { DeleteCategoryDialog } from './DeleteCategoryDialog'

type Prompt =
  | { kind: 'add-group' }
  | { kind: 'add-category'; groupId: string }
  | { kind: 'rename-group'; group: CategoryGroup }
  | { kind: 'rename-category'; category: Category }

export function CategoriesSection({ data }: { data: BudgetSnapshot }) {
  const [prompt, setPrompt] = useState<Prompt | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<Category | null>(null)

  const confirm = async (name: string) => {
    const current = prompt
    setPrompt(null)
    if (!current || !name.trim()) return
    if (current.kind === 'add-group') await addGroup(name)
    if (current.kind === 'add-category') await addCategory(current.groupId, name)
    if (current.kind === 'rename-group') await saveGroup({ ...current.group, name: name.trim() })
    if (current.kind === 'rename-category') await saveCategory({ ...current.category, name: name.trim() })
  }

  const removeGroup = async (group: CategoryGroup) => {
    setNotice(null)
    if (!(await deleteGroup(group.id))) setNotice(`In „${group.name}“ sind noch Kategorien.`)
  }

  return (
    <section className="settings-section" aria-labelledby="categories-heading">
      <h2 id="categories-heading">Kategorien</h2>
      {notice && (
        <p className="status-error" role="status">
          {notice}
        </p>
      )}
      {data.groups.map((group) => {
        const children = data.categories.filter((c) => c.groupId === group.id)
        return (
          <div key={group.id} className="cat-group">
            <div className="cat-row cat-group-row">
              <button className="ghost cat-name" onClick={() => setPrompt({ kind: 'rename-group', group })} aria-label={`Gruppe „${group.name}“ umbenennen`}>
                {group.name}
              </button>
              <button className="ghost icon-button" aria-label={`Gruppe „${group.name}“ nach oben`} onClick={() => void moveInList(data.groups, group.id, -1, (g) => putMany({ groups: g }).then(() => {}))}>
                <Icon name="up" size={18} />
              </button>
              <button className="ghost icon-button" aria-label={`Gruppe „${group.name}“ nach unten`} onClick={() => void moveInList(data.groups, group.id, 1, (g) => putMany({ groups: g }).then(() => {}))}>
                <Icon name="down" size={18} />
              </button>
              <button
                className={`ghost due-toggle${group.sortByDue ? ' on' : ''}`}
                aria-pressed={!!group.sortByDue}
                title="Kategorien nach dem nächsten Fälligkeitsmonat ihres Ziels ordnen"
                onClick={() => void saveGroup({ ...group, sortByDue: group.sortByDue ? undefined : true })}
              >
                Nach Fälligkeit
              </button>
              {children.length === 0 && (
                <button className="ghost icon-button danger" aria-label={`Gruppe „${group.name}“ löschen`} onClick={() => void removeGroup(group)}>
                  <Icon name="trash" size={18} />
                </button>
              )}
            </div>
            {children.map((category) => (
              <div key={category.id} className={`cat-row${category.hidden ? ' cat-hidden' : ''}`}>
                <button className="ghost cat-name" onClick={() => setPrompt({ kind: 'rename-category', category })} aria-label={`„${category.name}“ umbenennen`}>
                  {category.name}
                </button>
                <button className="ghost icon-button" aria-label={`„${category.name}“ nach oben`} onClick={() => void moveInList(children, category.id, -1, (c) => putMany({ categories: c }).then(() => {}))}>
                  <Icon name="up" size={18} />
                </button>
                <button className="ghost icon-button" aria-label={`„${category.name}“ nach unten`} onClick={() => void moveInList(children, category.id, 1, (c) => putMany({ categories: c }).then(() => {}))}>
                  <Icon name="down" size={18} />
                </button>
                <button
                  className="ghost icon-button"
                  aria-label={category.hidden ? `„${category.name}“ einblenden` : `„${category.name}“ ausblenden`}
                  title={category.hidden ? 'Einblenden' : 'Ausblenden'}
                  onClick={() => void saveCategory({ ...category, hidden: category.hidden ? undefined : true })}
                >
                  <Icon name={category.hidden ? 'eyeOff' : 'eye'} size={18} />
                </button>
                <button className="ghost icon-button danger" aria-label={`„${category.name}“ löschen`} onClick={() => {
                    setNotice(null)
                    setDeleting(category)
                  }}>
                  <Icon name="trash" size={18} />
                </button>
              </div>
            ))}
            <button className="ghost add-link" onClick={() => setPrompt({ kind: 'add-category', groupId: group.id })}>
              + Kategorie
            </button>
          </div>
        )
      })}
      <button onClick={() => setPrompt({ kind: 'add-group' })}>Neue Gruppe</button>
      {deleting && <DeleteCategoryDialog category={deleting} data={data} onClose={() => setDeleting(null)} />}
      {prompt && (
        <PromptDialog
          heading={
            prompt.kind === 'add-group'
              ? 'Neue Gruppe'
              : prompt.kind === 'add-category'
                ? 'Neue Kategorie'
                : prompt.kind === 'rename-group'
                  ? 'Gruppe umbenennen'
                  : 'Kategorie umbenennen'
          }
          initialValue={prompt.kind === 'rename-group' ? prompt.group.name : prompt.kind === 'rename-category' ? prompt.category.name : ''}
          confirmLabel={prompt.kind.startsWith('add') ? 'Anlegen' : 'Speichern'}
          onCancel={() => setPrompt(null)}
          onConfirm={(name) => void confirm(name)}
        />
      )}
    </section>
  )
}
