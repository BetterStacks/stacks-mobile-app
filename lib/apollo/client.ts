import {ApolloClient, InMemoryCache, HttpLink} from "@apollo/client";
import {setContext} from "@apollo/client/link/context";
import {onError} from "@apollo/client/link/error";
import {setUserToken} from "./store/handlers";
import {getValueFromStorage} from "@/utils/storage/getStorage";
import { ApolloLink, Observable } from "@apollo/client";
import { print } from "graphql";
import { loadErrorMessages, loadDevMessages } from "@apollo/client/dev";
import { saveSourceLink } from "./saveSource";

// Load detailed error messages in development
if (__DEV__) {
  loadDevMessages();
  loadErrorMessages();
}

// Define types for file objects
interface FileObject {
  uri: string;
  name: string;
  type: string;
}

// Custom fetch function that handles FormData uploads
const customFetch = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
  return fetch(input, init);
};

// Custom upload link to replace apollo-upload-client
const createCustomUploadLink = () => {
  return new ApolloLink(operation => {
    const { variables } = operation;
    const context = operation.getContext();
    const { hasUpload = false } = context;

    // If context has hasUpload flag, use FormData for file uploads
    if (hasUpload) {
      return new Observable(observer => {
        try {
          // Create FormData instance
          const formData = new FormData();
          
          // Handle both single file (add_file) and multiple files (add_files)
          const files = variables.files || [];
          const singleFile = variables.file;
          
          // Create a copy of variables without the file objects
          const variablesCopy = { ...variables };
          
          // Create the operations object and file map
          let fileMap: Record<string, string[]> = {};
          
          if (singleFile) {
            // Handle single file upload (add_file mutation)
            variablesCopy.file = null;
            
            const operations = {
              query: print(operation.query),
              variables: variablesCopy
            };
            
            formData.append('operations', JSON.stringify(operations));
            
            // Map for single file
            fileMap['0'] = ['variables.file'];
            formData.append('map', JSON.stringify(fileMap));
            
            // Append the single file
            const fileObject = {
              uri: singleFile.uri,
              name: singleFile.name,
              type: singleFile.type || 'application/octet-stream'
            };
            
            formData.append('0', fileObject as unknown as Blob);
            
          } else if (files.length > 0) {
            // Handle multiple files upload (add_files mutation) - existing logic
            variablesCopy.files = files.map(() => null);
            
            const operations = {
              query: print(operation.query),
              variables: variablesCopy
            };
            
            formData.append('operations', JSON.stringify(operations));
            
            // Create the map for files array
            files.forEach((_: any, i: number) => {
              fileMap[i.toString()] = [`variables.files.${i}`];
            });
            
            formData.append('map', JSON.stringify(fileMap));
            
            // Append each file with the correct format for React Native
            files.forEach((file: FileObject, i: number) => {              
              const fileObject = {
                uri: file.uri,
                name: file.name,
                type: file.type || 'application/octet-stream'
              };
              
              formData.append(i.toString(), fileObject as unknown as Blob);
            });
          }
          
          // Get the auth token from context headers
          const token = context.headers?.["X-Authorization"] || "";
          
          // Send the request with the proper headers
          fetch("https://api.betterstacks.com/graphql", {
            method: 'POST',
            headers: {
              "X-Authorization": token,
              // Let fetch API set the proper content-type with boundary
            },
            body: formData,
          })
            .then(response => {
              // Get the response text for debugging, since we might have a 500 error
              return response.text().then(text => {
                try {
                  // Try to parse it as JSON if possible
                  return { ok: response.ok, status: response.status, data: JSON.parse(text) };
                } catch (e) {
                  // If it's not JSON, return the raw text
                  return { ok: response.ok, status: response.status, text };
                }
              });
            })
            .then(result => {
              if (!result.ok) {
                throw new Error(`Network response was not ok: ${result.status}`);
              }
              
              // If we have data, process it
              if (result.data) {
                observer.next(result.data);
                observer.complete();
              } else {
                throw new Error("Invalid response format");
              }
            })
            .catch(error => {
              observer.error(error);
            });
        } catch (err) {
          observer.error(err);
        }
      });
    }
    
    // Default HTTP link behavior for non-upload operations
    return new HttpLink({
      uri: "https://api.betterstacks.com/graphql",
      fetch: customFetch,
    }).request(operation);
  });
};

const resetToken = onError(({ networkError }) => {
  if (
    networkError &&
    networkError.name === "ServerError" && // @ts-ignore
    networkError.statusCode === 401
  ) {
    // remove cached token on 401 from the server
    setUserToken("");
  }
});

const httpLink = new HttpLink({
  uri: "https://api.betterstacks.com/graphql",
  fetch: customFetch,
});

const setAuthorizationHeader = setContext(async (_, { headers }) => {
  // const token = userTokenVar();
  const token = await getValueFromStorage("token");

  return {
    headers: {
      ...headers,
      "X-Authorization": token ? `${token}` : "",
    },
  };
});

const customUploadLink = createCustomUploadLink();
const authFlowLink = setAuthorizationHeader.concat(resetToken);

const client = new ApolloClient({
  link: authFlowLink.concat(saveSourceLink).concat(customUploadLink),
  cache: new InMemoryCache(),
});

export default client;
