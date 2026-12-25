const path = require('path');
const webpack = require('webpack');
const { CleanWebpackPlugin } = require('clean-webpack-plugin');
const CircularDependencyPlugin = require('circular-dependency-plugin');
const MiniCssExtractPlugin = require('mini-css-extract-plugin');

module.exports = {
  mode: 'production',
  entry: './src/index.tsx',
  output: {
    path: path.resolve(__dirname, 'dist'),
    filename: 'bundle.js',
    globalObject: 'this',
    library: '@genflowly/component-library',
    libraryTarget: 'umd',
    umdNamedDefine: true,
  },
  devtool: 'source-map',
  module: {
    rules: [
      {
        test: /\.d\.ts$/,
        loader: 'ignore-loader',
      },
      {
        test: /\.(ts|tsx)$/,
        exclude: /node_modules/,
        use: 'ts-loader',
      },
      {
        test: /\.(scss|css)$/,
        use: [
          MiniCssExtractPlugin.loader,
          {
            loader: 'css-loader',
            options: {
              modules: {
                auto: /\.module\.\w+$/i,
                exportLocalsConvention: 'asIs',
                // Keep DOM class names readable for consumers/devtools
                localIdentName: '[name]__[local]--[hash:base64:5]',
              },
            },
          },
          'sass-loader',
        ],
      },
      {
        test: /\.svg$/,
        type: 'asset/inline',
      },
      {
        // KaTeX css references its math fonts; emit them beside main.css
        // instead of inlining (~20 fonts — inlining would bloat the bundle)
        test: /\.(woff2?|ttf|eot|otf)$/i,
        type: 'asset/resource',
        generator: { filename: 'fonts/[name][ext]' },
      },
      {
        test: /\.(js|jsx|ts|tsx)$/,
        use: ['source-map-loader'],
        enforce: 'pre',
      },
    ],
  },
  resolve: {
    extensions: ['.tsx', '.ts', '.js', '.jsx'],
    alias: {
      // The markdown editor's code fences: only the languages chat responses
      // highlight. Every language-data language would ship otherwise, since
      // the single chunk inlines their import()s (UA-85).
      '@codemirror/language-data$': path.resolve(
        __dirname,
        'src/components/widgets/TextEditorWidget/codeLanguages.ts'
      ),
      // The editor never shows its preview (enablePreview is off), so the
      // preview needs no highlighter: no refractor at all.
      '@uiw/react-markdown-preview$': '@uiw/react-markdown-preview/nohighlight',
    },
  },
  plugins: [
    new CleanWebpackPlugin(),
    // Library ships as a single UMD file: inline React.lazy chunks instead of
    // emitting separate chunk files consumers' bundlers can't load.
    new webpack.optimize.LimitChunkCountPlugin({ maxChunks: 1 }),
    new CircularDependencyPlugin({
      exclude: /node_modules/,
      failOnError: true,
      cwd: process.cwd(),
    }),
    new MiniCssExtractPlugin(),
  ],
  externals: {
    react: {
      commonjs: 'react',
      commonjs2: 'react',
      amd: 'react',
      root: 'React',
    },
    'react-dom': {
      commonjs: 'react-dom',
      commonjs2: 'react-dom',
      amd: 'react-dom',
      root: 'ReactDOM',
    },
    'react/jsx-runtime': {
      commonjs: 'react/jsx-runtime',
      commonjs2: 'react/jsx-runtime',
      amd: 'react/jsx-runtime',
      root: 'ReactJSXRuntime',
    },
    'react-i18next': {
      commonjs: 'react-i18next',
      commonjs2: 'react-i18next',
      amd: 'react-i18next',
      root: 'ReactI18next',
    },
    i18next: {
      commonjs: 'i18next',
      commonjs2: 'i18next',
      amd: 'i18next',
      root: 'i18next',
    },
    // ~3 MB of WebAssembly: left as a real import() so the app's bundler
    // splits it into a chunk that loads only when a HEIC is attached.
    'heic-to/csp': 'import heic-to/csp',
  },
};
