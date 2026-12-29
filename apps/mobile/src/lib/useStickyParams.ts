import { useState } from 'react'
import { useParams } from 'react-router-dom'

/** The route params; a page kept in the stack while another route is shown can lose them: then, the last ones it had. */
export function useStickyParams(): Readonly<Record<string, string | undefined>> {
  const params = useParams()
  const now = JSON.stringify(params)
  const [last, setLast] = useState({ json: now, params })
  if (now === last.json || !Object.values(params).some(Boolean)) return last.params
  setLast({ json: now, params })
  return params
}
