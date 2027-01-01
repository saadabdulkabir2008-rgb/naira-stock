import {it,expect} from 'vitest'
import {historyRows,groupBars,indicators,sizing} from '../../src/lib/labMath'
const prices=Array.from({length:16},(_,i)=>({date:'2026-01-'+String(i+1).padStart(2,'0'),open:i+1,high:i+3,low:i+1,close:i+2}))
it('uses actual OHLC values for grouped bars',()=>expect(groupBars(prices,'Monthly')).toEqual([{date:'2026-01-01',open:1,high:18,low:1,close:17}]))
it('does not invent missing history',()=>expect(indicators(prices)[8]).toEqual({sma:null,rsi:null}))
it('computes rolling average and RSI',()=>expect(indicators(prices)[14]).toEqual({sma:11.5,rsi:100}))
it('handles flat exercises',()=>expect(indicators(prices.map(x=>({...x,close:5})))[15].rsi).toBe(50))
it('does not allow impossible bars',()=>expect(()=>historyRows('2026-01-01,1,2,1,3','2026-01-01',3)).toThrow())
it('calculates whole units at a given risk limit',()=>expect(sizing(1000,1,10,9,12)).toEqual({units:10,loss:10,weight:10,reward:2}))
it('rejects a stop above the entry',()=>expect(sizing(1000,1,10,11,12)).toBeNull())

