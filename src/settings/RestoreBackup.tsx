import { useRef, useState } from 'react'
import { live } from '../model/types'
import { downloadBackup, readBackup, restoreBackup } from '../sync/backup'
import type { AllRecords } from '../sync/files'
import { ConfirmDialog } from '../ui/Dialogs'

/** „Sicherung einlesen“: replaces everything with the state in a downloaded ZIP. */
export function RestoreBackup() {
  const input = useRef<HTMLInputElement>(null)
  const [chosen, setChosen] = useState<AllRecords | null>(null)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)

  const choose = async (file: File) => {
    setMessage(null)
    const backup = await file.arrayBuffer().then((buffer) => readBackup(new Uint8Array(buffer)), () => null)
    if (backup) setChosen(backup)
    else setMessage({ ok: false, text: 'Das ist keine lesbare Sicherung dieser App. Es wurde nichts geändert.' })
  }

  const restore = async (backup: AllRecords) => {
    setChosen(null)
    setBusy(true)
    let saved = false
    try {
      await downloadBackup()
      saved = true
      await restoreBackup(backup)
      setMessage({ ok: true, text: 'Die Sicherung ist eingelesen.' })
    } catch {
      setMessage({ ok: false, text: saved ? 'Das Einlesen ist nicht ganz durchgelaufen. Bitte versuche es noch einmal.' : 'Der jetzige Stand konnte nicht gesichert werden. Es wurde nichts geändert.' })
    }
    setBusy(false)
  }

  const count = chosen ? live(chosen.transactions).length : 0
  return (
    <>
      <button className="ghost" onClick={() => input.current?.click()} disabled={busy}>
        Sicherung einlesen …
      </button>
      <input
        ref={input}
        type="file"
        accept=".zip,application/zip"
        aria-label="Sicherungsdatei"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0]
          // The same file can be chosen again.
          event.target.value = ''
          if (file) void choose(file)
        }}
      />
      {message && (
        <p className={message.ok ? 'sync-ok' : 'status-error'} role={message.ok ? 'status' : 'alert'}>
          {message.text}
        </p>
      )}
      {chosen && (
        <ConfirmDialog
          message="Sicherung einlesen?"
          detail={`Sie enthält ${count === 1 ? 'eine Buchung' : `${count} Buchungen`} und ersetzt den jetzigen Stand auf allen Geräten. Der jetzige Stand wird vorher als ZIP-Datei heruntergeladen.`}
          confirmLabel="Einlesen"
          onConfirm={() => void restore(chosen)}
          onCancel={() => setChosen(null)}
        />
      )}
    </>
  )
}
