import React, {useCallback, useEffect, useRef, useState} from "react";
import {Keyboard, Platform, StyleSheet, useColorScheme, View} from "react-native";
import {ReactNativeModal} from "react-native-modal";
import AddLinkView from "./AddLinkView";
import {setIsSuccessModalVisible, setSuccessModalMessage,} from "@/lib/apollo/store/handlers";
import {router} from "expo-router";
import FileUploadView from "../FileUploadView";
import VoiceNoteView from "../VoiceNoteView";
import AddPageView, {initialValue as EMPTY_PAGE} from "@/components/BottomDrawer/AddPageView";
import {QuickAdd} from "@/components/add/QuickAdd";
import {useMutation} from "@apollo/client";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {MUTATION_ADD_USER_PAGE} from "@/lib/api/graphql/mutations";
import {SELECTED_WORKSPACE_ID_KEY} from "@/lib/constants";
import {Toast} from "toastify-react-native";

type Props = {
  isVisible: boolean;
  onClose: () => void;
  customContent?: React.ReactNode;
  selectedCollectionId?: string;
};

const BottomDrawer = ({
  isVisible,
  onClose,
  customContent,
  selectedCollectionId,
}: Props) => {
  const colorScheme = useColorScheme() ?? undefined;
  // iOS: lift the sheet above the keyboard. The add sheet's text box autofocuses, and the keyboard
  // covered the whole sheet (text, Save, Collection, Photo, File, Voice). react-native-modal's
  // avoidKeyboard broke every sheet here (they no longer showed), so this only adds a bottom margin.
  const keyboardHeight = useKeyboardHeight();
  
  // const navigation = useNavigation<TAfterAuthStackNavigationProp>();
  const [isAddLinkView, setIsAddLinkView] = useState(false);
  const [isFileUploadView, setIsFileUploadView] = useState(false);
  const [isMediaUploadView, setIsMediaUploadView] = useState(false);
  const [isVoiceNoteView, setIsVoiceNoteView] = useState(false);
  const [isAddPageView, setIsAddPageView] = useState(false);
  const [fileType, setFileType] = useState<"document" | "media">("document");

  useEffect(() => {
    if (!isVisible) {
      setIsAddLinkView(false);
      setIsFileUploadView(false);
      setIsMediaUploadView(false);
      setIsVoiceNoteView(false);
      setIsAddPageView(false);
    }
  }, [isVisible]);

  useEffect(() => {
    if (isVisible && selectedCollectionId) {
      setIsAddLinkView(true);
    }
  }, [isVisible, selectedCollectionId]);

  const handleSuccess = useCallback(
    (message: { title: string; description: string }) => {
      setSuccessModalMessage({
        ...message,
        closeText: "Got it!",
        preventNavigation: true,
      });
      setIsSuccessModalVisible(true);
    },
    [],
  );

  const handleNewDocument = () => {
    setFileType("document");
    setIsFileUploadView(true);
  };

  const handleNewMedia = () => {
    setFileType("media");
    setIsMediaUploadView(true);
  };

  const handleNewVoiceNote = () => {
    setIsVoiceNoteView(true);
  };

  // A screen to open once the sheet has closed (see onDismiss / onModalHide).
  const pendingRoute = useRef<string | null>(null);
  const openPending = useCallback(() => {
    const route = pendingRoute.current;
    pendingRoute.current = null;
    if (route) router.push(route as any);
  }, []);

  const handleNewCollection = useCallback(() => {
    pendingRoute.current = "/collection/create";
    onClose();
  }, [onClose]);

  // New page: create it right away and open the editor, where the title is typed (no title step first).
  const [addPage, {loading: creatingPage}] = useMutation(MUTATION_ADD_USER_PAGE);
  const handleNewPage = async () => {
    try {
      const repositoryId = await AsyncStorage.getItem(SELECTED_WORKSPACE_ID_KEY).catch(() => null);
      const {data} = await addPage({
        variables: {
          title: "Untitled Document",
          note_content: JSON.stringify(EMPTY_PAGE),
          collection_ids: selectedCollectionId ? [selectedCollectionId] : null,
          repository_ids: repositoryId ? [repositoryId] : null,
          source: "mobile",
        },
        refetchQueries: ["QUERY_PAGES", "QUERY_LATEST_SAVES"],
      });
      const id = data?.add_user_page?.id;
      if (!id) throw new Error("no page id");
      // Open the editor once the sheet has finished closing (onModalHide): iOS drops a push made
      // while a modal is still dismissing, which left the new page unopened.
      pendingRoute.current = `/page/${id}`;
      onClose();
    } catch {
      Toast.error("Couldn't create the page", "bottom");
    }
  };

  const handleBack = () => {
    setIsAddLinkView(false);
    setIsFileUploadView(false);
    setIsMediaUploadView(false);
    setIsVoiceNoteView(false);
    setIsAddPageView(false);
  };

  return (
    <ReactNativeModal
      isVisible={isVisible}
      onBackdropPress={onClose}
      onSwipeComplete={onClose}
      swipeDirection={["down"]}
      style={styles.modal}
      useNativeDriver
      useNativeDriverForBackdrop
      backdropOpacity={0.4}
      propagateSwipe
      // iOS: onDismiss fires once the native modal is really gone (a push before that is dropped).
      // onModalHide only means the JS animation ended, so it waits a beat as a fallback (Android has
      // no onDismiss). openPending runs the route once, whichever comes first.
      onDismiss={openPending}
      onModalHide={() => {
        if (pendingRoute.current) setTimeout(openPending, Platform.OS === "ios" ? 600 : 0);
      }}
    >
      <View style={[colorScheme === 'dark' ? styles.content_dark : styles.content, { marginBottom: keyboardHeight }]}>
        <View style={colorScheme === 'dark' ? styles.indicator_dark : styles.indicator} />
        {customContent ? (
          customContent
        ) : !isAddLinkView && !isFileUploadView && !isMediaUploadView && !isVoiceNoteView && !isAddPageView ? (
          <QuickAdd
            onPhoto={handleNewMedia}
            onFile={handleNewDocument}
            onVoice={handleNewVoiceNote}
            onPage={handleNewPage}
            onCollection={handleNewCollection}
            onDone={onClose}
            creatingPage={creatingPage}
          />
        ) : isAddLinkView ? (
          <AddLinkView
            onBack={handleBack}
            onClose={onClose}
            onSuccess={handleSuccess}
            selectedCollectionId={selectedCollectionId}
          />
        ) : isAddPageView ? (<AddPageView
            onBack={handleBack}
            onClose={onClose}
            onSuccess={handleSuccess}
            selectedCollectionId={selectedCollectionId}
        />) : isFileUploadView || isMediaUploadView ? (
          <FileUploadView
            onBack={handleBack}
            onClose={onClose}
            onSuccess={handleSuccess}
            fileType={fileType}
          />
        ) : (
          <VoiceNoteView
            onBack={handleBack}
            onClose={onClose}
            onSuccess={handleSuccess}
          />
        )}

        {/*{isAddPageView && }*/}
      </View>
    </ReactNativeModal>
  );
};

const styles = StyleSheet.create({
  modal: {
    justifyContent: "flex-end",
    margin: 0,
  },
  content: {
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingTop: 8,
    paddingBottom: 0,
  },
  content_dark: {
    backgroundColor: "#171717",
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingTop: 8,
    paddingBottom: 20,
  },
  // @ts-ignore
  content_dark: {
    backgroundColor: "#171717",
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingTop: 8,
    paddingBottom: 20,
  },
  indicator: {
    width: 50,
    height: 4,
    backgroundColor: "#E5E5E5",
    alignSelf: "center",
    marginBottom: 8,
    borderRadius: 2,
  },
  indicator_dark: {
    width: 50,
    height: 4,
    backgroundColor: "#333333",
    alignSelf: "center",
    marginBottom: 8,
    borderRadius: 2,
  },
  container: {
    padding: 16,
  },
  container_dark: {
    padding: 16,
  },
  option: {
    flexDirection: "row",
    alignItems: "center",
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: "#E5E5E5",
  },
  option_dark: {
    flexDirection: "row",
    alignItems: "center",
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: "#262626",
  },
  lastOption: {
    borderBottomWidth: 0,
  },
  optionText: {
    marginLeft: 16,
    fontSize: 16,
    color: "#000000",
  },
  optionText_dark: {
    marginLeft: 16,
    fontSize: 16,
    color: "#FFFFFF",
  },
});

export default BottomDrawer;

function useKeyboardHeight() {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    if (Platform.OS !== "ios") return;
    const show = Keyboard.addListener("keyboardWillShow", (e) => setHeight(e.endCoordinates.height));
    const hide = Keyboard.addListener("keyboardWillHide", () => setHeight(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return height;
}
