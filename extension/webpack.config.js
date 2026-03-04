// webpack.config.js – bundles extension source into dist/
const path = require("path");
const CopyPlugin = require("copy-webpack-plugin");

module.exports = (env, argv) => ({
  mode: argv.mode || "development",
  devtool: argv.mode === "production" ? false : "cheap-module-source-map",

  entry: {
    background: "./src/background.ts",
    contentScript: "./src/contentScript.ts",
    sidepanel: "./src/sidepanel.ts",
  },

  output: {
    path: path.resolve(__dirname, "dist"),
    filename: "[name].js",
    clean: true,
  },

  resolve: {
    extensions: [".ts", ".tsx", ".js"],
  },

  module: {
    rules: [
      {
        test: /\.tsx?$/,
        use: [
          {
            loader: "ts-loader",
            options: { transpileOnly: true },
          },
        ],
        exclude: /node_modules/,
      },
      {
        test: /\.css$/,
        use: ["style-loader", "css-loader"],
      },
    ],
  },

  plugins: [
    new CopyPlugin({
      patterns: [
        { from: "public", to: "." },       // manifest.json, icons, sidepanel.html
      ],
    }),
  ],
});
