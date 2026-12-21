-- Figma .fig files can exceed 100 MB; raise the design-file cap to 200 MB.
update storage.buckets set file_size_limit = 209715200 where id = 'project-files';
