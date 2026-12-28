/**
 * LQ-17: the liquidity map's on/off switch, one for every chart (the main wall chart, its detail view, the Trade Rail,
 * Potential Buys and In Trades). Kept in this browser; on by default. Display only.
 */
import { ref, watch } from 'vue'

const KEY = 'lq-liquidity'
const read = () => { try { return localStorage.getItem(KEY) !== '0' } catch { return true } }
export const liquidityOn = ref(read())
watch(liquidityOn, (v) => { try { localStorage.setItem(KEY, v ? '1' : '0') } catch { /* private mode: stays for this visit */ } })
export const toggleLiquidity = () => { liquidityOn.value = !liquidityOn.value }
