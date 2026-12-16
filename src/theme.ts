import { createTheme, type MantineColorsTuple } from '@mantine/core';

const saudeTeal: MantineColorsTuple = [
  '#e6f7f4',
  '#ccece6',
  '#99d9cd',
  '#66c6b4',
  '#33b39b',
  '#009a7e',
  '#007862',
  '#00604f',
  '#004a3d',
  '#00352b',
];

export const theme = createTheme({
  primaryColor: 'saude',
  primaryShade: 6,
  colors: {
    saude: saudeTeal,
  },
  fontFamily:
    'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
  headings: {
    fontFamily:
      'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
    fontWeight: '700',
  },
  defaultRadius: 'md',
  components: {
    Card: {
      defaultProps: {
        withBorder: true,
        radius: 'md',
        padding: 'lg',
      },
    },
    Button: {
      defaultProps: {
        radius: 'md',
      },
    },
    Select: {
      defaultProps: {
        radius: 'md',
        checkIconPosition: 'right',
        allowDeselect: false,
      },
    },
    TextInput: {
      defaultProps: {
        radius: 'md',
      },
    },
    Textarea: {
      defaultProps: {
        radius: 'md',
      },
    },
    Modal: {
      defaultProps: {
        radius: 'md',
        centered: true,
      },
    },
  },
});
