// "Read it again" for the open page (UEP-93): pulling down, coming back to
// UEP and a connection that returns all ask the same reads.
import { useEffect } from 'react'

const reads = new Set()

/** @param {() => void} reload asked when the open page is refreshed */
export function useRefresh(reload) {
  useEffect(() => {
    reads.add(reload)
    return () => { reads.delete(reload) }
  }, [reload])
}
export const refreshPage = () => reads.forEach((reload) => reload())
