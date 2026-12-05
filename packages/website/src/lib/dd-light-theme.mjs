// Light code theme for the documentation: warm paper, navy text, blue commands.
export const ddLightTheme = {
  name: 'dd-light',
  type: 'light',
  colors: { 'editor.background': '#fffefa', 'editor.foreground': '#1b2a3d' },
  tokenColors: [
    { settings: { foreground: '#1b2a3d' } },
    { scope: ['comment', 'punctuation.definition.comment'], settings: { foreground: '#7b8ba0' } },
    { scope: ['support.function', 'entity.name.function', 'keyword.control', 'keyword.other', 'support.function.builtin', 'entity.name.command'], settings: { foreground: '#3154d4', fontStyle: '500' } },
    { scope: ['support.type.property-name', 'meta.object-literal.key', 'string.json support.type.property-name'], settings: { foreground: '#f0531e' } },
    { scope: ['constant.language', 'constant.numeric', 'constant.character.escape', 'keyword.operator', 'storage'], settings: { foreground: '#3154d4' } },
    { scope: ['entity.name.type'], settings: { foreground: '#163964', fontStyle: '600' } },
    { scope: ['string', 'string.quoted'], settings: { foreground: '#163964' } },
    { scope: ['variable', 'variable.parameter', 'variable.other'], settings: { foreground: '#1b2a3d' } },
    { scope: ['punctuation'], settings: { foreground: '#566679' } },
  ],
};
