// Ambient type for the boundary the app imports from generated code.
// The generated route registry (src/generated/routes.jsx → .tsx after Phase 5) is
// authored by the generator, not hand-typed — this keeps App.tsx type-safe against it.
declare module '*/generated/routes' {
  export const GENERATED_ROUTES: Array<{
    table_code: string
    display_name: string
    path: string
    [key: string]: unknown
  }>
}
