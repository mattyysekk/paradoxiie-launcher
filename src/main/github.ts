/* Where GitHub is. (testing: PARADOXIIE_GITHUB stands in for github.com, PARADOXIIE_API for api.github.com) */
export const WEB = process.env.PARADOXIIE_GITHUB || 'https://github.com'
export const API = process.env.PARADOXIIE_API || 'https://api.github.com'
export const AGENT = 'Paradoxiie-Launcher'

/** who is asking (account.ts): the pass to ask with, and another one when GitHub turned that down (null: nobody is signed in) */
export interface Asker {
  token: () => Promise<string | null>
  refused: (token: string) => Promise<string | null>
}
