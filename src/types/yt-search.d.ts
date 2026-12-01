declare module 'yt-search' {
  const ytSearch: (query: string | { videoId: string }) => Promise<any>;
  export default ytSearch;
}
