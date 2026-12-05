[![Known Vulnerabilities](https://snyk.io/test/github/tg970/PERN-Advanced-Starter/badge.svg)](https://snyk.io/test/github/tg970/PERN-Advanced-Starter)

# PERN-Advanced-Starter
The PERN stack: [PostgresSQL](https://www.postgresql.org/), [Express](https://expressjs.com/), [React](https://reactjs.org/), &amp; [Node](https://nodejs.org/en/)

###### Live example: [PERN-Starter](https://pern-starter.herokuapp.com/)

What makes this an advanced starter app you ask? This project folds together several tools that come together for a powerful dev environment and good start for a fully functional production application. It employs an 'advanced' implementation of [pg-promise](http://vitaly-t.github.io/pg-promise/) for interaction with a SQL database with additional basic security concerns added to the [Express](https://expressjs.com/) server.

Here's a list of the other fun bits folded into this project:
- [ESLint](https://eslint.org/): Style guide, syntax, and developer error finder and enforcer
- [Webpack](https://webpack.js.org/): Static module bundler, complier, & hot-reloader
- [Redux](https://redux.js.org/): Predictable state container/manager for JavaScript apps
- [React-Router](https://github.com/ReactTraining/react-router#readme): “Dynamic Routing” (navigation) for React client
- [React Material UI](https://material-ui.com/): Component library implementing Google's [Material Design](https://material.io/)
- [Material-UI Kit](https://www.creative-tim.com/product/material-kit-react): Curated mid-level component library complete with view examples
- [Axios](https://github.com/axios/axios): Promise based HTTP client for the browser and node.js

## Using this project

This project uses [Neon](https://neon.tech/) for PostgreSQL. Create a Neon project and database branch before starting the application.

This project requires Node.js 20 or newer and npm 10 or newer.

Copy the environment template and replace `DATABASE_URL` with the connection string from the Neon console:

	$ cp .env.example .env

Use Neon's pooled endpoint for this Express application. Its hostname contains `-pooler`, and the URL should retain `channel_binding=require&sslmode=verify-full`.

Then to get going using this starter app, first fork the repo:

![fork](https://raw.githubusercontent.com/tg970/PERN-Advanced-Starter/master/src/assets/img/fork.png)

Then clone the fork to your local machine:

  `$ git clone https://github.com/*YOUR-USERNAME-HERE*/PERN-Advanced-Starter.git`

> **Why fork?** That way you can make your own changes, save them to github, and even share them with the main fork.

Hop into the project directory and install the dependencies:

	$ cd PERN-Advanced-Starter
	$ npm ci


> ![audit report](https://raw.githubusercontent.com/tg970/PERN-Advanced-Starter/master/src/assets/img/Audit_2019-04-12.png)
> If you have npm v6+ installed and notice there were more than 0 vulnerabilities are found, run: `npm audit fix`

This is a constant battle: check your dependencies regularly and update them. More about npm's audit functionality [here](https://docs.npmjs.com/getting-started/running-a-security-audit).


To start the Webpack dev server run:

	$ npm run dev

And to build for deployment/production run:

	$ npm run build
	$ npm start

Initialize the Neon schema and seed the starter data from your terminal:

	$ npm run db:setup

The setup command is idempotent. Schema and seed operations are intentionally not exposed as public HTTP routes.

## What's happening under the hood

#### pg-promise: [Read up on it.](https://github.com/vitaly-t/pg-promise)

#### Other Config files:
_.babelrc_ - [Babel](https://babeljs.io/) is a toolchain used by Webpack to convert ECMAScript 2015+ code into a backwards compatible version of JavaScript for old browsers or environments. This file tells Babel our presets and plugins.

_.eslintrc.json_ - This config file tells [ESLint](https://eslint.org/) our settings for interpreting and reporting errors and warnings while we're writing our code. Delete or add rules, change style guide, whatever you want, this is where you do it. For this to work you'll need to make sure you have a linter and eslint installed in your code editor.  

_nodemon.json_ - When Webpack spins up a dev server it also starts [nodemon](https://nodemon.io/) in the background to proxy for api calls. This file tells nodemon which directory to watch for changes and restart when files are updated.

_.webpack.config.js_ - Oh the magic of Webpack! This file gives Webpack all the important details for doing what it does. Again this file is configurable; for more information visit [the configuration docs](https://webpack.js.org/configuration/).




## How did we get here?

There are so many resources out there to help developers resolve issues and build new skills and tools. I'm very thankful for the sharing of knowledge and I wanted to put this project together to help other devs that are hoping to try their hand at a full-stack React application.

This starter app was inspired and guided by the following resources:

- [Simple React Full Stack](https://github.com/crsandeep/simple-react-full-stack)
- [Webpack](https://webpack.js.org/)
- [Postgres Advanced Demo](https://github.com/vitaly-t/pg-promise-demo)
- [React & Redux Tutorial](https://www.valentinog.com/blog/react-redux-tutorial-beginners/)
- [React - Material UI Kit](https://www.creative-tim.com/product/material-kit-react)
