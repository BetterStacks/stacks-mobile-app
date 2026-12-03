#!/bin/sh
# Xcode Cloud runs this right after cloning. The repo doesn't commit node_modules or ios/Pods,
# so install the JavaScript packages and the CocoaPods dependencies before Xcode builds.
set -e

export HOMEBREW_NO_INSTALL_CLEANUP=TRUE
export HOMEBREW_NO_AUTO_UPDATE=1
brew install node cocoapods

cd "$CI_PRIMARY_REPOSITORY_PATH"
if [ -f package-lock.json ]; then npm ci; else npm install --no-audit --no-fund; fi

cd ios
pod install
