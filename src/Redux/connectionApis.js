import { baseApis } from "./main/baseApis";

const connectionApis = baseApis.injectEndpoints({
  endpoints: (builder) => ({
    // GET /spreadsheet/connected → { connected_sheets: [{ spreadsheet_url, item_count, ... }] }
    getConnectedSheets: builder.query({
      query: () => "/spreadsheet/connected",
      providesTags: ["Connection"],
    }),

    // DELETE /spreadsheet/unlink  { spreadsheet_url, delete_data }
    unlinkSheet: builder.mutation({
      query: (data) => ({
        url: "/spreadsheet/unlink",
        method: "DELETE",
        body: data,
      }),
      invalidatesTags: ["Connection", "Products"],
    }),

    // GET /users/bol-credentials → { client_id, is_secret_set, updated_at }  (404 if none)
    getBolCredentials: builder.query({
      query: () => "/users/bol-credentials",
      providesTags: ["Connection"],
    }),

    // POST /users/bol-credentials  { client_id, client_secret }
    saveBolCredentials: builder.mutation({
      query: (data) => ({
        url: "/users/bol-credentials",
        method: "POST",
        body: data,
      }),
      // "Products" matters because the account's price multiplier feeds the catalog's
      // selling price — saving a new multiplier has to refetch those rows.
      invalidatesTags: ["Connection", "BolOffers", "Analytics", "Products", "Drafts"],
    }),

    // PATCH /users/bol-credentials/{account_id}/multiplier
    // Quick markup change from the account list — no client secret required.
    updateBolMultiplier: builder.mutation({
      query: ({ accountId, price_multiplier }) => ({
        url: `/users/bol-credentials/${accountId}/multiplier`,
        method: "PATCH",
        body: { price_multiplier },
      }),
      invalidatesTags: ["Connection", "Products", "Drafts"],
    }),

    // DELETE /users/bol-credentials/{account_id}
    deleteBolCredentials: builder.mutation({
      query: (accountId) => ({
        url: `/users/bol-credentials/${accountId}`,
        method: "DELETE",
      }),
      invalidatesTags: ["Connection", "BolOffers", "Analytics", "Orders", "Products"],
    }),

    // POST /users/bol-credentials/{account_id}/test
    testBolAccount: builder.mutation({
      query: (accountId) => ({
        url: `/users/bol-credentials/${accountId}/test`,
        method: "POST",
      }),
      invalidatesTags: ["Connection"],
    }),

    // GET /users/amazon-credentials → { email, is_secret_set, has_totp } (404 if none)
    getAmazonCredentials: builder.query({
      query: () => "/users/amazon-credentials",
      providesTags: ["Connection"],
    }),

    // POST /users/amazon-credentials  { email, password, totp_secret? }
    saveAmazonCredentials: builder.mutation({
      query: (data) => ({
        url: "/users/amazon-credentials",
        method: "POST",
        body: data,
      }),
      invalidatesTags: ["Connection"],
    }),
    // POST /spreadsheet/import-public  { spreadsheet_url, sheet_id? }
    importPublicSheet: builder.mutation({
      query: (data) => ({
        url: "/spreadsheet/import-public",
        method: "POST",
        body: data,
      }),
      invalidatesTags: ["Connection", "Products"],
    }),

    // POST /spreadsheet/import-oauth  { spreadsheet_url, access_token, refresh_token, sheet_id? }
    importOAuthSheet: builder.mutation({
      query: (data) => ({
        url: "/spreadsheet/import-oauth",
        method: "POST",
        body: data,
      }),
      invalidatesTags: ["Connection", "Products"],
    }),

    // GET /spreadsheet/list-user-sheets ? access_token=...
    getListUserSheets: builder.query({
      query: (access_token) => `/spreadsheet/list-user-sheets?access_token=${access_token}`,
    }),

    // GET /spreadsheet/tabs ? spreadsheet_url=... & access_token=...
    getSpreadsheetTabs: builder.query({
      query: ({ spreadsheet_url, access_token }) => {
        let url = `/spreadsheet/tabs?spreadsheet_url=${encodeURIComponent(spreadsheet_url)}`;
        if (access_token) url += `&access_token=${access_token}`;
        return url;
      },
    }),

    exchangeGoogleCode: builder.mutation({
      query: (data) => ({
        url: "/spreadsheet/exchange-code",
        method: "POST",
        body: data,
      }),
    }),

    // POST /spreadsheets/reconnect { spreadsheet_url, access_token, refresh_token, sheet_id? }
    reconnectSpreadsheet: builder.mutation({
      query: (data) => ({
        url: "/spreadsheets/reconnect",
        method: "POST",
        body: data,
      }),
      invalidatesTags: ["Connection", "Products"],
    }),

    // --- BRAND BLACKLIST ENDPOINTS ---
    // GET /blacklist/sheets
    getBlacklistSheets: builder.query({
      query: () => "/blacklist/sheets",
      providesTags: ["Blacklist"],
    }),

    // POST /blacklist/import-public { spreadsheet_url, sheet_id? }
    importPublicBlacklist: builder.mutation({
      query: (data) => ({
        url: "/blacklist/import-public",
        method: "POST",
        body: data,
      }),
      invalidatesTags: ["Blacklist", "Products"],
    }),

    // POST /blacklist/import-oauth { spreadsheet_url, sheet_id?, title?, access_token?, refresh_token? }
    importOAuthBlacklist: builder.mutation({
      query: (data) => ({
        url: "/blacklist/import-oauth",
        method: "POST",
        body: data,
      }),
      invalidatesTags: ["Blacklist", "Products"],
    }),

    // POST /blacklist/sync { spreadsheet_url }
    syncBlacklistSheet: builder.mutation({
      query: (data) => ({
        url: "/blacklist/sync",
        method: "POST",
        body: data,
      }),
      invalidatesTags: ["Blacklist", "Products"],
    }),

    // POST /blacklist/unlink { spreadsheet_url }
    unlinkBlacklistSheet: builder.mutation({
      query: (data) => ({
        url: "/blacklist/unlink",
        method: "POST",
        body: data,
      }),
      invalidatesTags: ["Blacklist", "Products"],
    }),

    // GET /blacklist/brands
    getBlacklistedBrands: builder.query({
      query: () => "/blacklist/brands",
      providesTags: ["Blacklist"],
    }),
  }),
  overrideExisting: true,
});

export const {
  useGetConnectedSheetsQuery,
  useUnlinkSheetMutation,
  useGetBolCredentialsQuery,
  useSaveBolCredentialsMutation,
  useUpdateBolMultiplierMutation,
  useDeleteBolCredentialsMutation,
  useTestBolAccountMutation,
  useGetAmazonCredentialsQuery,
  useSaveAmazonCredentialsMutation,
  useImportPublicSheetMutation,
  useImportOAuthSheetMutation,
  useLazyGetListUserSheetsQuery,
  useLazyGetSpreadsheetTabsQuery,
  useExchangeGoogleCodeMutation,
  useReconnectSpreadsheetMutation,
  useGetBlacklistSheetsQuery,
  useImportPublicBlacklistMutation,
  useImportOAuthBlacklistMutation,
  useSyncBlacklistSheetMutation,
  useUnlinkBlacklistSheetMutation,
  useGetBlacklistedBrandsQuery,
} = connectionApis;

export default connectionApis;

