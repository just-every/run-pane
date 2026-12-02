declare module '*/operator-auth/crypto.mjs' {
 export function opaqueToken(): string
 export function validToken(value:unknown): value is string
 export function hashToken(secret:string,purpose:string,token:string): Promise<string>
}
