#!/bin/sh
# Xcode Cloud runs this right after cloning. The repo doesn't commit node_modules or ios/Pods,
# so install the JavaScript packages and the CocoaPods dependencies before Xcode builds.
set -e

export HOMEBREW_NO_INSTALL_CLEANUP=TRUE
export HOMEBREW_NO_AUTO_UPDATE=1
brew install node cocoapods

cd "$CI_PRIMARY_REPOSITORY_PATH"
npm ci --no-audit --no-fund

cd ios
pod install

# Each upload needs a unique build number. Use Xcode Cloud's build number for the app and the
# share extension (the extension's must match the app's).
if [ -n "$CI_BUILD_NUMBER" ]; then
  /usr/libexec/PlistBuddy -c "Set :CFBundleVersion $CI_BUILD_NUMBER" "$CI_PRIMARY_REPOSITORY_PATH/ios/Stacks/Info.plist"
  sed -i '' "s/CURRENT_PROJECT_VERSION = [0-9]*;/CURRENT_PROJECT_VERSION = $CI_BUILD_NUMBER;/" "$CI_PRIMARY_REPOSITORY_PATH/ios/Stacks.xcodeproj/project.pbxproj"
fi
